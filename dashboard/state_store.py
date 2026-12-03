"""The plugin's one piece of owned data: ``<root>/plugin-data/hermes-mission-control/state.json``.

Holds Mason's snoozes, archived-report keys and last-visit time (decision M6). ``read_state`` is the read
path (never writes, never creates the directory). ``apply_op`` is the only writer and is reached only from
``PUT /state``: one allow-listed operation per call, validated, under an inter-process lock (profile plugin
hosts are separate processes), re-read under the lock, pruned, then replaced atomically (temp file in the same
directory, flush + fsync, ``os.replace``).
"""

from __future__ import annotations

import contextlib
import json
import math
import os
import re
import sys
import tempfile
import time
from pathlib import Path

VERSION = 1
LABEL_UNREADABLE = "saved state unreadable"
KEY_RE = re.compile(r"^(card|approval|clarify|job|report):[A-Za-z0-9_.:\-]{1,200}$")
MAX_SNOOZES = 500
MAX_ARCHIVED = 2000
MAX_BYTES = 256 * 1024
PAST_SLACK_S = 24 * 3600
FUTURE_LIMIT_S = 60 * 24 * 3600
LOCK_TIMEOUT_S = 10.0
MAX_EPOCH_S = 2**53  # stored timestamps beyond this are not representable as page numbers
OPS = {
    "snooze": {"op", "key", "until"},
    "unsnooze": {"op", "key"},
    "archive": {"op", "key"},
    "unarchive": {"op", "key"},
    "set_last_visit": {"op", "at"},
}


class StateError(ValueError):
    """An invalid request; maps to HTTP 422."""


class StateLockTimeout(RuntimeError):
    """Another process held the state lock for too long; maps to HTTP 503."""


def empty_state() -> dict:
    return {"version": VERSION, "snoozes": [], "archived": [], "last_visit_at": None}


def _is_number(value) -> bool:
    """A finite epoch-seconds number within +-MAX_EPOCH_S. Ints are compared directly (never coerced to float,
    which raises OverflowError for very large JSON integers); ``math.isfinite`` applies to floats only."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    if isinstance(value, float) and not math.isfinite(value):
        return False
    return -MAX_EPOCH_S <= value <= MAX_EPOCH_S


def validate_state(data) -> dict:
    """Return a normalized state or raise ``ValueError``. Unknown top-level keys are refused."""
    if not isinstance(data, dict) or set(data) - {"version", "snoozes", "archived", "last_visit_at"}:
        raise ValueError("not a state object")
    if data.get("version") != VERSION:
        raise ValueError("unknown state version")
    snoozes, archived = data.get("snoozes", []), data.get("archived", [])
    if not isinstance(snoozes, list) or not isinstance(archived, list):
        raise ValueError("snoozes/archived must be lists")
    clean_snoozes = []
    for item in snoozes:
        if (not isinstance(item, dict) or set(item) != {"key", "until"} or not isinstance(item["key"], str)
                or not KEY_RE.match(item["key"]) or not _is_number(item["until"])):
            raise ValueError("bad snooze entry")
        clean_snoozes.append({"key": item["key"], "until": int(item["until"])})
    for key in archived:
        if not isinstance(key, str) or not KEY_RE.match(key):
            raise ValueError("bad archived entry")
    last = data.get("last_visit_at")
    if last is not None and not _is_number(last):
        raise ValueError("bad last_visit_at")
    return {"version": VERSION, "snoozes": clean_snoozes, "archived": list(archived),
            "last_visit_at": int(last) if last is not None else None}


def _load(path: Path) -> dict | None:
    """The stored state, ``None`` when the file is missing; raises ``ValueError``/``OSError`` when unreadable."""
    try:
        size = path.stat().st_size
    except FileNotFoundError:
        return None
    if size > MAX_BYTES:
        raise ValueError("state file too large")
    with open(path, encoding="utf-8") as handle:
        return validate_state(json.load(handle))


def read_state(path: Path) -> dict:
    """``StateResponse`` for ``GET /state``. Read-only: a missing file is an empty state (no label)."""
    try:
        state = _load(Path(path))
    except (OSError, ValueError):
        return {"ok": False, "label": LABEL_UNREADABLE, "state": empty_state()}
    return {"ok": True, "label": None, "state": state or empty_state()}


def validate_op(body, now: int) -> dict:
    if not isinstance(body, dict):
        raise StateError("body must be an object")
    op = body.get("op")
    if not isinstance(op, str) or op not in OPS:
        raise StateError("unknown op")
    if set(body) != OPS[op]:
        raise StateError(f"{op} takes exactly: {', '.join(sorted(OPS[op]))}")
    if "key" in body and (not isinstance(body["key"], str) or not KEY_RE.match(body["key"])):
        raise StateError("invalid key")
    for field in ("until", "at"):
        if field in body:
            value = body[field]
            if not _is_number(value) or not (now - PAST_SLACK_S <= value <= now + FUTURE_LIMIT_S):
                raise StateError(f"{field} must be epoch seconds within [now - 1 day, now + 60 days]")
    return body


def prune(state: dict, now: int, card_statuses=None) -> dict:
    """Drop expired snoozes, and snoozes on ``card:`` keys whose card is done/archived or gone.
    ``card_statuses(ids) -> {id: status}`` or ``None`` when the board cannot be read (cards then kept)."""
    snoozes = [s for s in state["snoozes"] if s["until"] > now]
    card_ids = [s["key"][5:] for s in snoozes if s["key"].startswith("card:")]
    if card_ids and card_statuses is not None:
        try:
            statuses = card_statuses(card_ids)
        except Exception:  # noqa: BLE001 - board unreadable: keep card snoozes rather than guess
            statuses = None
        if statuses is not None:
            snoozes = [s for s in snoozes if not s["key"].startswith("card:")
                       or statuses.get(s["key"][5:]) not in (None, "done", "archived")]
    return {**state, "snoozes": snoozes}


def apply(state: dict, body: dict) -> dict:
    """Pure: the new state after one validated operation."""
    op, key = body["op"], body.get("key")
    snoozes, archived = list(state["snoozes"]), list(state["archived"])
    last = state["last_visit_at"]
    if op == "snooze":
        snoozes = [s for s in snoozes if s["key"] != key]
        if len(snoozes) >= MAX_SNOOZES:
            raise StateError(f"at most {MAX_SNOOZES} snoozes")
        snoozes.append({"key": key, "until": int(body["until"])})
    elif op == "unsnooze":
        snoozes = [s for s in snoozes if s["key"] != key]
    elif op == "archive":
        if key not in archived:
            archived.append(key)
        archived = archived[-MAX_ARCHIVED:]
    elif op == "unarchive":
        archived = [k for k in archived if k != key]
    elif op == "set_last_visit":
        last = int(body["at"])
    return {"version": VERSION, "snoozes": snoozes, "archived": archived, "last_visit_at": last}


def _serialize(state: dict) -> bytes:
    """Fit under MAX_BYTES by dropping the oldest archived keys first."""
    while True:
        data = json.dumps(state, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
        if len(data) <= MAX_BYTES:
            return data
        if not state["archived"]:
            raise StateError("state too large")
        drop = max(1, len(state["archived"]) // 20)
        state = {**state, "archived": state["archived"][drop:]}


@contextlib.contextmanager
def _locked(lock_path: Path):
    fd = os.open(lock_path, os.O_RDWR | os.O_CREAT, 0o600)
    try:
        deadline = time.monotonic() + LOCK_TIMEOUT_S
        if sys.platform == "win32":
            import msvcrt
            while True:
                try:
                    msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
                    break
                except OSError:
                    if time.monotonic() > deadline:
                        raise StateLockTimeout("state file is busy") from None
                    time.sleep(0.05)
            try:
                yield
            finally:
                os.lseek(fd, 0, os.SEEK_SET)
                msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            while True:
                try:
                    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except OSError:
                    if time.monotonic() > deadline:
                        raise StateLockTimeout("state file is busy") from None
                    time.sleep(0.05)
            try:
                yield
            finally:
                fcntl.flock(fd, fcntl.LOCK_UN)
    finally:
        os.close(fd)


def _replace(src: str, dst: Path) -> None:
    for attempt in range(5):  # Windows refuses a rename over a file another process has open for a moment
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if attempt == 4:
                raise
            time.sleep(0.05 * (attempt + 1))


def write_atomic(path: Path, data: bytes) -> None:
    fd, tmp = tempfile.mkstemp(prefix=".state.", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        _replace(tmp, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise
    if sys.platform != "win32":
        with contextlib.suppress(OSError):
            dir_fd = os.open(path.parent, os.O_RDONLY)
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)


def apply_op(path: Path, body, now: int, card_statuses=None) -> dict:
    """``PUT /state``: validate, lock, re-read, apply, prune, write atomically. Returns a ``StateResponse``.
    A corrupt file is replaced by valid content (starting from empty)."""
    body = validate_op(body, now)
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with _locked(path.with_name(path.name + ".lock")):
        try:
            current = _load(path) or empty_state()
        except (OSError, ValueError):
            current = empty_state()
        state = apply(prune(current, now, card_statuses), body)  # prune first so the limits count live entries
        data = _serialize(state)
        write_atomic(path, data)
    return {"ok": True, "label": None, "state": json.loads(data)}
