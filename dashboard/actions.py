"""Card actions: the only kanban writes Mission Control may cause (mission-control-data-access, "Allow-listed
write actions only"). This is the only module that mutates the board, and it does so only by running the
public ``hermes kanban --board default <verb>`` command with a verb from ``ALLOWED_VERBS``; it never writes SQL.

Every action first re-checks the card through a read-only connection (``kanban_read``): a card that is no
longer in the state the page showed, or whose latest block/review event id differs, is a conflict and nothing is
written. Comments are authored ``mason`` and the text goes after ``--`` so a leading ``-`` is never a flag.

Verified against the real CLI (Hermes v0.23.6) on a temporary board: see ``docs/contract.md``.
"""

from __future__ import annotations

import argparse
import contextlib
import importlib.util
import io
import logging
import os
import re
import sqlite3
import subprocess
import sys
import threading
import zlib
from pathlib import Path

# ``hermes_plugins`` is a prefix Hermes routes to gateway.log; every WARNING also lands in errors.log.
logger = logging.getLogger("hermes_plugins.hermes_mission_control")

ALLOWED_VERBS = frozenset({"comment", "unblock", "complete", "reopen-review"})
AUTHOR = "mason"
BOARD = "default"
CLI_TIMEOUT_S = 25
MAX_TEXT = 4000
MAX_LABEL = 60
DECISION_KEY_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
TASK_ID_RE = re.compile(r"^[A-Za-z0-9_\-]{1,64}$")
DEFAULT_CHANGES_TEXT = "Changes requested"

# Command prefix that runs the Hermes CLI. ``None`` = the plugin host's own interpreter (the Hermes venv).
# Tests set this (or ``MC_HERMES_CLI``, a path to a ``hermes`` executable) to point at a fake or a temp board.
CLI_PREFIX: list[str] | None = None


def _sibling(name: str):
    module_name = f"hermes_mission_control_{name}"
    if module_name not in sys.modules:
        spec = importlib.util.spec_from_file_location(module_name, Path(__file__).with_name(f"{name}.py"))
        module = importlib.util.module_from_spec(spec)
        sys.modules[module_name] = module
        spec.loader.exec_module(module)
    return sys.modules[module_name]


_kr = _sibling("kanban_read")
_paths = _sibling("paths")


class ActionError(Exception):
    """Maps to an HTTP error: ``status`` and a JSON ``body``."""

    def __init__(self, status: int, body: dict):
        super().__init__(body.get("error", "error"))
        self.status = status
        self.body = body


def _cli_prefix() -> list[str]:
    if CLI_PREFIX:
        return list(CLI_PREFIX)
    override = os.environ.get("MC_HERMES_CLI", "").strip()
    if override:
        return [override]
    return [sys.executable, "-m", "hermes_cli.main"]


# The Hermes CLI takes ~2 s to start (interpreter + imports), and an answer runs it twice (comment, unblock): that
# was the whole 5-10 s wait on a Needs-you action. When this backend runs inside Hermes (the normal case), the same
# verbs run in-process through the CLI's own entry point (identical parsing, gates and output, ~5 ms). The
# subprocess stays for tests / ``MC_HERMES_CLI`` overrides, a missing ``hermes_cli``, and a stray worker pin.
_INPROC_LOCK = threading.Lock()  # redirect_stdout/stderr are process-wide: one in-process run at a time
_inproc_state: dict = {"tried": False, "mod": None, "parser": None}


def _inproc_module():
    """``hermes_cli.kanban`` with a reusable parser for it, or ``None`` when it cannot be imported here."""
    with _INPROC_LOCK:
        if not _inproc_state["tried"]:
            _inproc_state["tried"] = True
            try:
                # A guarded, dynamic import (never a static one: the backend stays stdlib-only and works without
                # Hermes importable). Any failure falls back to the public CLI subprocess.
                mod = importlib.import_module("hermes_cli.kanban")
                wrap = argparse.ArgumentParser(prog="mc-kanban", add_help=False)
                wrap.exit_on_error = False  # type: ignore[attr-defined]
                _inproc_state["parser"] = mod.build_parser(wrap.add_subparsers(dest="_top"))
                _inproc_state["mod"] = mod
            except Exception as exc:  # noqa: BLE001 - any failure means: use the subprocess
                logger.info("in-process kanban unavailable, using the CLI subprocess: %s: %s",
                            type(exc).__name__, exc)
        return _inproc_state["mod"]


def _use_inprocess() -> bool:
    if CLI_PREFIX or os.environ.get("MC_HERMES_CLI", "").strip():
        return False
    if os.environ.get("HERMES_KANBAN_TASK"):
        return False  # the CLI refuses unblock inside a worker; the subprocess path strips the pin
    return _inproc_module() is not None


def _kanban_inprocess(argv: list[str]) -> subprocess.CompletedProcess:
    out, err = io.StringIO(), io.StringIO()
    code = 1
    with _INPROC_LOCK, contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        try:
            args = _inproc_state["parser"].parse_args(argv)
            code = int(_inproc_state["mod"].kanban_command(args) or 0)
        except SystemExit as exc:
            code = exc.code if isinstance(exc.code, int) else 1
        except Exception as exc:  # noqa: BLE001 - reported like a failed CLI run
            print(f"error: {type(exc).__name__}: {exc}", file=sys.stderr)
            code = 1
    return subprocess.CompletedProcess(argv, code, out.getvalue(), err.getvalue())


def _kanban(verb: str, *args: str) -> subprocess.CompletedProcess:
    """Run one allow-listed ``hermes kanban`` verb. The only place a kanban write is started."""
    if verb not in ALLOWED_VERBS:
        raise ValueError(f"kanban verb {verb!r} is not allow-listed")
    if _use_inprocess():
        return _kanban_inprocess(["--board", BOARD, verb, *args])
    env = dict(os.environ)
    env.pop("HERMES_KANBAN_TASK", None)  # the CLI refuses unblock inside a worker
    argv = [*_cli_prefix(), "kanban", "--board", BOARD, verb, *args]
    root = _paths.hermes_root()
    return subprocess.run(argv, env=env, cwd=str(root) if root.is_dir() else None, capture_output=True,
                          text=True, encoding="utf-8", errors="replace", timeout=CLI_TIMEOUT_S,
                          stdin=subprocess.DEVNULL, check=False)


def _tail(text: str | None, limit: int = 500) -> str:
    return (text or "").strip()[-limit:]


def _step(step: str, verb: str, *args: str) -> None:
    task_id = args[0] if args else None
    try:
        proc = _kanban(verb, *args)
    except (OSError, subprocess.TimeoutExpired) as exc:
        logger.warning("kanban %s failed to run: step=%s task_id=%s error=%s: %s", verb, step, task_id,
                       type(exc).__name__, _tail(str(exc)))
        raise ActionError(502, {"error": "cli_failed", "step": step, "detail": str(exc)[:500]}) from exc
    if proc.returncode != 0:
        detail = _tail(proc.stderr or proc.stdout)
        logger.warning("kanban %s failed: step=%s task_id=%s returncode=%s stderr_tail=%r", verb, step, task_id,
                       proc.returncode, detail)
        raise ActionError(502, {"error": "cli_failed", "step": step, "code": proc.returncode, "detail": detail})


def _comment(task_id: str, text: str) -> None:
    _step("comment", "comment", task_id, "--author", AUTHOR, "--", text)


# --- validation ----------------------------------------------------------------------------------------------

def _invalid(detail: str) -> ActionError:
    return ActionError(422, {"error": "invalid", "detail": detail})


def _check_body(body, allowed: set[str], required: set[str]) -> dict:
    if not isinstance(body, dict):
        raise _invalid("body must be an object")
    extra, missing = set(body) - allowed, required - set(body)
    if extra or missing:
        raise _invalid(f"unexpected {sorted(extra)} / missing {sorted(missing)}")
    event_id = body.get("event_id")
    if isinstance(event_id, bool) or not isinstance(event_id, int):
        raise _invalid("event_id must be an integer")
    return body


def _text(value, field: str, *, required: bool = False) -> str:
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise _invalid(f"{field} must be a string")
    if "\x00" in value:
        raise _invalid(f"{field} contains a NUL character")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise _invalid(f"{field} is not valid Unicode") from None
    value = value.strip()
    if required and not value:
        raise _invalid(f"{field} is empty")
    if len(value) > MAX_TEXT:
        raise _invalid(f"{field} is longer than {MAX_TEXT} characters")
    return value


def decision_text(decision: str, label: str | None, note: str) -> str:
    """``DECISION: <key> (<Label>)`` (``DECISION: yes`` / ``no`` for a yes/no ask) plus the note."""
    head = f"DECISION: {decision} ({label})" if label else f"DECISION: {decision}"
    return f"{head}\n\n{note}" if note else head


# --- the conflict check (read-only) --------------------------------------------------------------------------

def _check(task_id: str, expected_status: str, event_id: int, comments: tuple[str, ...] = ()) -> dict:
    """Read-only re-check. Returns ``{"event": ..., "existing": {text: bool}}`` or raises 404/409/503 (a failed
    open or a SQLite error from its queries is the 503 kanban_unavailable)."""
    if not TASK_ID_RE.match(task_id or ""):
        raise ActionError(404, {"error": "not_found"})
    try:
        conn, _mode = _kr.open_readonly(_paths.kanban_db_path())
    except _kr.KanbanUnavailable as exc:
        raise ActionError(503, {"error": "kanban_unavailable", "detail": str(exc)}) from exc
    try:
        task = _kr.get_task(conn, task_id)
        if task is None:
            raise ActionError(404, {"error": "not_found"})
        event = (_kr.latest_block_event(conn, task_id) if expected_status == "blocked"
                 else _kr.latest_review_event(conn, task_id))
        if task["status"] != expected_status or event is None or event["id"] != event_id:
            raise ActionError(409, {"error": "stale", "status": task["status"],
                                    "event_id": event["id"] if event else None})
        existing = {text: _kr.has_comment_since(conn, task_id, AUTHOR, text, event["created_at"])
                    for text in comments}
        return {"event": event, "existing": existing}
    except sqlite3.Error as exc:
        raise ActionError(503, {"error": "kanban_unavailable", "detail": str(exc)}) from exc
    finally:
        conn.close()


def _result(task_id: str) -> dict:
    status = None
    try:
        conn, _mode = _kr.open_readonly(_paths.kanban_db_path())
        try:
            task = _kr.get_task(conn, task_id)
            status = task["status"] if task else None
        finally:
            conn.close()
    except Exception:  # noqa: BLE001 - the write succeeded; the status echo is best effort
        status = None
    return {"ok": True, "card": {"id": task_id, "status": status}}


# --- per-card serialization ---------------------------------------------------------------------------------

# A fixed stripe of locks; a card id always maps to the same one (a stable hash), held across the check, the
# comment and the unblock of an answer or a resume, so two requests for the same card in this backend process
# never both comment or both unblock. The array never grows, whatever ids requests name; two cards that share a
# stripe merely serialize. A second backend process does not share them: across processes the pre-unblock
# re-check below bounds the race (docs/contract.md).
_CARD_LOCK_STRIPES = 64
_CARD_LOCKS: tuple[threading.Lock, ...] = tuple(threading.Lock() for _ in range(_CARD_LOCK_STRIPES))


def _card_lock(task_id: str) -> threading.Lock:
    return _CARD_LOCKS[zlib.crc32(task_id.encode("utf-8", "surrogatepass")) % _CARD_LOCK_STRIPES]


def _comment_then_unblock(task_id: str, event_id: int, text: str) -> dict:
    """Under the card's lock: the conflict check, the comment unless an identical one since the block event is
    already there (a retry), a read-only re-check that the card still shows the same block event, then unblock.
    A changed event after the comment is a 409 with the comment kept and no unblock. When a comment is on the card
    (written now or already there), an error from the re-check says so: ``"step": "unblock"`` and
    ``"comment_saved": true`` on its 409 stale or 503 kanban_unavailable body."""
    with _card_lock(task_id):
        check = _check(task_id, "blocked", event_id, (text,) if text else ())
        if text and not check["existing"][text]:
            _comment(task_id, text)
        try:
            _check(task_id, "blocked", event_id)
        except ActionError as exc:
            if text and exc.status in (409, 503):
                exc.body = {**exc.body, "step": "unblock", "comment_saved": True}
            raise
        _step("unblock", "unblock", task_id)
    return _result(task_id)


# --- routes' bodies ------------------------------------------------------------------------------------------

def answer(task_id: str, body) -> dict:
    body = _check_body(body, {"event_id", "decision", "label", "note"}, {"event_id", "decision"})
    decision = body["decision"]
    if not isinstance(decision, str) or not DECISION_KEY_RE.match(decision) or len(decision) > 64:
        raise _invalid("decision must be a lowercase kebab-case key")
    label = _text(body.get("label"), "label")
    if len(label) > MAX_LABEL or "\n" in label:
        raise _invalid(f"label must be one line of at most {MAX_LABEL} characters")
    text = decision_text(decision, label or None, _text(body.get("note"), "note"))
    # A retry after a failed unblock finds the decision already on the card and only unblocks.
    return _comment_then_unblock(task_id, body["event_id"], text)


def reply(task_id: str, body) -> dict:
    body = _check_body(body, {"event_id", "text"}, {"event_id", "text"})
    text = _text(body.get("text"), "text", required=True)
    _check(task_id, "blocked", body["event_id"])
    _comment(task_id, text)
    return _result(task_id)


def resume(task_id: str, body) -> dict:
    """Send & resume (``text``) or Resume without reply (no or empty ``text``): the optional comment, then
    ``unblock``. A retry after a failed unblock finds the identical comment since the block event and skips it."""
    body = _check_body(body, {"event_id", "text"}, {"event_id"})
    text = _text(body.get("text"), "text")
    return _comment_then_unblock(task_id, body["event_id"], text)


def review(task_id: str, body) -> dict:
    body = _check_body(body, {"event_id", "action", "note"}, {"event_id", "action"})
    action = body["action"]
    if action not in ("accept", "changes"):
        raise _invalid("action must be accept or changes")
    note = _text(body.get("note"), "note")
    text = note if action == "accept" else (note or DEFAULT_CHANGES_TEXT)
    check = _check(task_id, "review", body["event_id"], (text,) if text else ())
    if text and not check["existing"][text]:
        _comment(task_id, text)
    if action == "accept":
        _step("complete", "complete", task_id)
    else:
        _step("reopen-review", "reopen-review", task_id)
    return _result(task_id)
