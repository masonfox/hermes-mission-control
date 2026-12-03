"""Read-only view of the shared kanban board (``kanban.db``), with stdlib ``sqlite3`` only.

Never imports ``hermes_cli.kanban_db`` (its ``connect()`` runs schema migrations and is a private core
import) and never writes. Opening follows ``docs/research/kanban-readonly-probe.md``:

1. ``file:<path>?mode=ro``;
2. on "unable to open database file" (macOS on an idle WAL database with no ``-shm``), a ``mode=rw``
   connection with ``PRAGMA query_only=1``, only when no ``-wal`` holds frames and the sqlite3 binding can turn
   checkpoint-on-close off (not on Python 3.11), with checkpoint-on-close and auto-checkpoint off: SQLite refuses every write statement; like any reader it may create the
   ``-wal``/``-shm`` side files, never changing the main database file;
3. if that fails too (read-only directory), ``immutable=1``, but only when no ``-wal`` file exists, so every
   committed row is in the main file; when the fallback was refused for lack of checkpoint-on-close control
   and the directory is writable, a writer could commit into a new ``-wal`` that ``immutable`` would not see,
   so that case is a gap;
4. otherwise the source is unavailable (a labeled gap, never fabricated counts).
"""

from __future__ import annotations

import contextlib
import heapq
import json
import os
import sqlite3
from pathlib import Path

OPEN_TIMEOUT_S = 5.0
RECENT_DONE_WINDOW_S = 7 * 24 * 3600
RECENT_DONE_MAX = 200
ACTIVE_MAX = 3
LATEST_MAX = 140

PERSON_KINDS = (None, "needs_input", "capability")
WAIT_KINDS = ("dependency", "transient")
BUCKETS = ("running", "ready", "todo", "triage", "scheduled", "review", "blocked_person",
           "waiting_cards_time", "done")
FINISHED = ("done", "archived")
BLOCK_EVENT_KINDS = ("blocked", "gave_up")


class KanbanUnavailable(Exception):
    """The board cannot be read; ``str(exc)`` is the short label shown on the page."""


class _NoCheckpointControl(sqlite3.OperationalError):
    """The ``query_only`` fallback was refused because checkpoint-on-close cannot be disabled (Python 3.11)."""


def _probe(conn: sqlite3.Connection) -> sqlite3.Connection:
    conn.execute("SELECT count(*) FROM sqlite_master").fetchone()
    return conn


def _open_ro(uri: str) -> sqlite3.Connection:
    return _probe(sqlite3.connect(f"{uri}?mode=ro", uri=True, timeout=OPEN_TIMEOUT_S))


def _open_query_only(path: Path) -> sqlite3.Connection:
    """``query_only`` fallback that cannot change the main file: refused when the ``-wal`` holds frames (closing
    the last connection would checkpoint them), opened ``mode=rw`` (never creates a missing file), with
    checkpoint-on-close and auto-checkpoint off. Refused (fail closed) when this sqlite3 binding cannot disable
    checkpoint-on-close (Python 3.11 has no ``Connection.setconfig``): a writer starting after the WAL check could
    otherwise leave this connection to close last and checkpoint its frames into the main file."""
    if not (hasattr(sqlite3, "SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE") and hasattr(sqlite3.Connection, "setconfig")):
        raise _NoCheckpointControl("checkpoint-on-close cannot be disabled: query_only fallback refused")
    try:
        wal_size = Path(f"{path}-wal").stat().st_size  # one stat: the sidecar may vanish at any moment
    except FileNotFoundError:
        wal_size = 0
    except OSError as exc:
        raise KanbanUnavailable(f"kanban.db unreadable: {exc}") from exc
    if wal_size > 0:
        raise sqlite3.OperationalError("live WAL: query_only fallback refused")
    conn = sqlite3.connect(f"{Path(path).resolve().as_uri()}?mode=rw", uri=True, timeout=OPEN_TIMEOUT_S)
    try:
        conn.setconfig(sqlite3.SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, True)
        conn.execute("PRAGMA wal_autocheckpoint=0")
        conn.execute("PRAGMA query_only=1")
        if conn.execute("PRAGMA query_only").fetchone()[0] != 1:
            raise sqlite3.OperationalError("query_only not honored")
        return _probe(conn)
    except sqlite3.Error:
        conn.close()
        raise


def _open_immutable(uri: str) -> sqlite3.Connection:
    return _probe(sqlite3.connect(f"{uri}?immutable=1", uri=True, timeout=OPEN_TIMEOUT_S))


def _dir_writable(directory: Path) -> bool:
    return os.access(directory, os.W_OK)


def open_readonly(path: Path) -> tuple[sqlite3.Connection, str]:
    """Return ``(connection, open_mode)`` with open_mode ``ro`` | ``query_only`` | ``immutable``."""
    path = Path(path)
    if not path.is_file():
        raise KanbanUnavailable("kanban.db not found")
    # Resolve once: the URI, the directory writability check and every -wal probe must name the same real file
    # (a symlinked kanban.db in a read-only directory may point at a board in a writable one).
    path = path.resolve()
    uri = path.as_uri()
    try:
        conn, mode = _open_ro(uri), "ro"
    except sqlite3.OperationalError as exc:
        if "unable to open database file" not in str(exc):
            raise KanbanUnavailable(f"kanban.db unreadable: {exc}") from exc
        try:
            conn, mode = _open_query_only(path), "query_only"
        except sqlite3.Error as exc2:
            if isinstance(exc2, _NoCheckpointControl) and _dir_writable(path.parent):
                # immutable bypasses WAL and locking: a writer could commit into a new -wal it would never see
                raise KanbanUnavailable("kanban.db cannot be opened read-only on this Python (writable directory, "
                                        "no checkpoint-on-close control)") from exc2
            if Path(f"{path}-wal").exists():
                raise KanbanUnavailable("kanban.db cannot be opened read-only (live WAL, read-only directory)") from exc2
            try:
                conn, mode = _open_immutable(uri), "immutable"
            except sqlite3.Error as exc3:
                raise KanbanUnavailable(f"kanban.db unreadable: {exc3}") from exc3
    except sqlite3.Error as exc:
        raise KanbanUnavailable(f"kanban.db unreadable: {exc}") from exc
    conn.row_factory = sqlite3.Row
    return conn, mode


# --- small helpers -------------------------------------------------------------------------------------------

def _json_dict(text) -> dict:
    if not text:
        return {}
    try:
        value = json.loads(text)
    except (TypeError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def _int_or_none(value):
    if isinstance(value, bool):
        return None
    try:
        if isinstance(value, (int, float)):
            return int(value)
        if isinstance(value, str):
            return int(float(value))
    except (ValueError, OverflowError):  # unparseable text, or an infinite REAL / "inf" text
        return None
    return None


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}


def _bot(assignee) -> str | None:
    name = (assignee or "").strip().lower()
    return name or None


def _first_line(text, limit: int = LATEST_MAX) -> str | None:
    if not isinstance(text, str):
        return None
    for line in text.splitlines():
        line = line.strip()
        if line:
            return line[:limit]
    return None


# --- queries -------------------------------------------------------------------------------------------------

def _projection(cols: set[str], wanted) -> str:
    """A SELECT list over ``tasks`` that reads absent optional columns as NULL (older/variant schemas)."""
    return ", ".join(c if c in cols else f"NULL AS {c}" for c in wanted)


def _tasks(conn: sqlite3.Connection) -> list[dict]:
    cols = _columns(conn, "tasks")
    if not cols:
        raise KanbanUnavailable("kanban.db has no tasks table")
    wanted = ("id", "title", "assignee", "status", "created_at", "started_at", "completed_at", "block_kind",
              "session_id", "last_failure_error")
    return [dict(r) for r in conn.execute(
        f"SELECT {_projection(cols, wanted)} FROM tasks WHERE status NOT IN ('archived', 'done')")]


def _done_counts(conn: sqlite3.Connection) -> list[tuple]:
    """``(assignee, count)`` of every done task, aggregated in SQL (history is never materialized). Without an
    ``assignee`` column every done task is one unassigned aggregate."""
    select = _projection(_columns(conn, "tasks"), ("assignee",))
    return conn.execute(
        f"SELECT {select}, COUNT(*) FROM tasks WHERE status = 'done' GROUP BY 1").fetchall()


def _recent_done(conn: sqlite3.Connection, since: int) -> list[dict]:
    """Up to ``RECENT_DONE_MAX`` done tasks completed at or after ``since``, newest first (integer seconds, then
    id). SQLite orders the window under a ``LIMIT`` (a bounded top-N sort, never the whole window); each row is
    normalized as before (a ``completed_at`` that does not parse as a finite number is skipped). Only when skipped
    rows leave the result short is the next bounded page read."""
    cols = _columns(conn, "tasks")
    if "completed_at" not in cols:
        return []
    select = _projection(cols, ("id", "title", "assignee", "completed_at"))
    recent: list[dict] = []
    offset = 0
    while True:
        page = conn.execute(
            f"SELECT {select} FROM tasks "
            "WHERE status = 'done' AND completed_at IS NOT NULL AND CAST(completed_at AS REAL) >= ? "
            "ORDER BY CAST(CAST(completed_at AS REAL) AS INTEGER) DESC, id ASC LIMIT ? OFFSET ?",
            (since, RECENT_DONE_MAX, offset)).fetchall()
        for row in page:
            completed = _int_or_none(row["completed_at"])
            if completed is None or completed < since:
                continue
            recent.append({"id": row["id"], "title": row["title"] or "", "assignee": _bot(row["assignee"]),
                           "completed_at": completed})
            if len(recent) >= RECENT_DONE_MAX:
                return recent
        if len(page) < RECENT_DONE_MAX:
            return recent
        offset += RECENT_DONE_MAX


def _open_parent_counts(conn: sqlite3.Connection) -> dict[str, int]:
    """``{child id: number of its parents that are not finished}`` (done or archived parents, and links to a
    missing parent, do not count). A child is gated exactly when it is a key here."""
    if not _columns(conn, "task_links"):
        return {}
    rows = conn.execute(
        "SELECT l.child_id, COUNT(*) FROM task_links l LEFT JOIN tasks p ON p.id = l.parent_id "
        "WHERE p.id IS NOT NULL AND p.status NOT IN ('done', 'archived') GROUP BY l.child_id")
    return {r[0]: r[1] for r in rows}


def latest_event(conn: sqlite3.Connection, task_id: str, kinds: tuple[str, ...]) -> dict | None:
    marks = ", ".join("?" for _ in kinds)
    row = conn.execute(
        f"SELECT id, kind, payload, created_at FROM task_events WHERE task_id = ? AND kind IN ({marks}) "
        "ORDER BY id DESC LIMIT 1", (task_id, *kinds)).fetchone()
    if row is None:
        return None
    return {"id": row["id"], "kind": row["kind"], "payload": _json_dict(row["payload"]),
            "created_at": _int_or_none(row["created_at"])}


def latest_block_event(conn: sqlite3.Connection, task_id: str) -> dict | None:
    return latest_event(conn, task_id, BLOCK_EVENT_KINDS)


def latest_review_event(conn: sqlite3.Connection, task_id: str) -> dict | None:
    return latest_event(conn, task_id, ("review_requested",))


def get_task(conn: sqlite3.Connection, task_id: str) -> dict | None:
    row = conn.execute("SELECT id, status, assignee FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return dict(row) if row else None


def card_statuses(conn: sqlite3.Connection, ids) -> dict[str, str]:
    ids = list(ids)
    found: dict[str, str] = {}
    for start in range(0, len(ids), 500):
        chunk = ids[start:start + 500]
        marks = ", ".join("?" for _ in chunk)
        for row in conn.execute(f"SELECT id, status FROM tasks WHERE id IN ({marks})", chunk):
            found[row[0]] = row[1]
    return found


def has_comment_since(conn: sqlite3.Connection, task_id: str, author: str, body: str, since) -> bool:
    row = conn.execute(
        "SELECT 1 FROM task_comments WHERE task_id = ? AND author = ? AND body = ? AND created_at >= ? LIMIT 1",
        (task_id, author, body, since or 0)).fetchone()
    return row is not None


def _review_summary_full(conn: sqlite3.Connection, task_id: str) -> str | None:
    row = conn.execute(
        "SELECT summary FROM task_runs WHERE task_id = ? AND outcome = 'review_requested' "
        "ORDER BY id DESC LIMIT 1", (task_id,)).fetchone()
    return row["summary"] if row and isinstance(row["summary"], str) else None


def _run_session(conn: sqlite3.Connection, task_id: str) -> str | None:
    for row in conn.execute("SELECT metadata FROM task_runs WHERE task_id = ? ORDER BY id DESC LIMIT 5",
                            (task_id,)):
        session = _json_dict(row["metadata"]).get("session_id")
        if isinstance(session, str) and session:
            return session
    return None


def _latest_line(conn: sqlite3.Connection, task_id: str) -> str | None:
    row = conn.execute("SELECT body FROM task_comments WHERE task_id = ? ORDER BY id DESC LIMIT 1",
                       (task_id,)).fetchone()
    line = _first_line(row["body"]) if row else None
    if line:
        return line
    row = conn.execute("SELECT kind FROM task_events WHERE task_id = ? ORDER BY id DESC LIMIT 1",
                       (task_id,)).fetchone()
    return row["kind"][:LATEST_MAX] if row and row["kind"] else None


def _latest_event_times(conn: sqlite3.Connection, ids) -> dict:
    """``{task_id: latest event created_at}`` for ``ids``, in one query per 500 ids. Each id gets a scalar
    ``MAX`` subquery, which the ``(task_id, created_at)`` index answers with one seek (a grouped ``MAX`` walks every
    matching event)."""
    ids = list(ids)
    found: dict = {}
    for start in range(0, len(ids), 500):
        chunk = ids[start:start + 500]
        values = ", ".join("(?)" for _ in chunk)
        for row in conn.execute(f"WITH ids(id) AS (VALUES {values}) SELECT id, (SELECT MAX(created_at) "
                                "FROM task_events e WHERE e.task_id = ids.id) FROM ids", chunk):
            if row[1] is not None:
                found[row[0]] = _int_or_none(row[1])
    return found


def bucket_of(task: dict, open_parent: bool) -> str | None:
    status = task.get("status")
    if status == "blocked":
        return "blocked_person" if (task.get("block_kind") or None) in PERSON_KINDS else "waiting_cards_time"
    if status == "todo":
        return "waiting_cards_time" if open_parent else "todo"
    if status in ("running", "ready", "triage", "scheduled", "review", "done"):
        return status
    return None


def _needs_you_card(conn: sqlite3.Connection, task: dict, open_parents: int = 0) -> dict:
    created = _int_or_none(task.get("created_at"))
    if task["status"] == "blocked":
        event = latest_block_event(conn, task["id"])
        payload = event["payload"] if event else {}
        reason = payload.get("reason") if event and event["kind"] == "blocked" else payload.get("error")
        if not isinstance(reason, str) or not reason:
            reason = task.get("last_failure_error") if isinstance(task.get("last_failure_error"), str) else None
        kind = task.get("block_kind") if task.get("block_kind") in ("needs_input", "capability") else None
        full = None
    else:
        event = latest_review_event(conn, task["id"])
        payload = event["payload"] if event else {}
        reason = payload.get("summary") if isinstance(payload.get("summary"), str) else None
        kind = None
        full = _review_summary_full(conn, task["id"])
    session = task.get("session_id") if isinstance(task.get("session_id"), str) and task.get("session_id") else None
    return {
        "id": task["id"],
        "title": task.get("title") or "",
        "assignee": _bot(task.get("assignee")),
        "status": task["status"],
        "block_kind": kind,
        "event_id": event["id"] if event else None,
        "since": (event["created_at"] if event and event["created_at"] is not None else created) or 0,
        "reason": reason,
        "review_summary_full": full,
        "session_id": session or _run_session(conn, task["id"]),
        "open_parents": open_parents,
    }


@contextlib.contextmanager
def _read_snapshot(conn: sqlite3.Connection):
    """One read transaction, so every statement of a board read sees the same committed snapshot. Ended with
    ROLLBACK (nothing was written); a connection already inside a transaction is left to its owner."""
    if conn.in_transaction:
        yield
        return
    conn.execute("BEGIN DEFERRED")
    try:
        yield
    finally:
        conn.execute("ROLLBACK")


def read_board(conn: sqlite3.Connection, now: int) -> dict:
    """The kanban half of ``GET /summary`` (see ``docs/contract.md``), minus ``ok``/``error``/``open_mode``."""
    with _read_snapshot(conn):
        return _read_board(conn, now)


def _read_board(conn: sqlite3.Connection, now: int) -> dict:
    tasks = _tasks(conn)
    gated = _open_parent_counts(conn)
    totals = dict.fromkeys(BUCKETS, 0)
    bots: dict[str, dict] = {}
    cards: list[dict] = []
    active: dict[str, list[dict]] = {}
    for assignee, count in _done_counts(conn):
        totals["done"] += count
        bot = _bot(assignee)
        if bot is not None:
            bots.setdefault(bot, {**dict.fromkeys(BUCKETS, 0), "active": []})["done"] += count
    candidates = [t for t in tasks if t["status"] in ("running", "ready") and _bot(t.get("assignee")) is not None
                  and not (t["status"] == "running" and _int_or_none(t.get("started_at")))]
    event_times = _latest_event_times(conn, [t["id"] for t in candidates])
    for task in tasks:
        bucket = bucket_of(task, task["id"] in gated)
        if bucket is None:
            continue
        totals[bucket] += 1
        bot = _bot(task.get("assignee"))
        if bot is not None:
            entry = bots.setdefault(bot, {**dict.fromkeys(BUCKETS, 0), "active": []})
            entry[bucket] += 1
        if bucket in ("blocked_person", "review"):
            cards.append(_needs_you_card(conn, task, gated.get(task["id"], 0)))
        elif bucket in ("running", "ready") and bot is not None:
            since = (_int_or_none(task.get("started_at")) if bucket == "running" else None) \
                or event_times.get(task["id"]) or _int_or_none(task.get("created_at")) or 0
            active.setdefault(bot, []).append({"id": task["id"], "title": task.get("title") or "",
                                               "status": bucket, "since": since})
    recent = _recent_done(conn, now - RECENT_DONE_WINDOW_S)
    for bot, items in active.items():
        top = heapq.nsmallest(ACTIVE_MAX, items, key=lambda c: (c["status"] != "running", -c["since"], c["id"]))
        for item in top:
            item["latest"] = _latest_line(conn, item["id"])
        bots[bot]["active"] = [{k: c[k] for k in ("id", "title", "status", "latest", "since")} for c in top]
    cards.sort(key=lambda c: (c["since"], c["id"]))
    return {"cards": cards, "bots": dict(sorted(bots.items())), "totals": totals, "recent_done": recent}


def empty_board() -> dict:
    return {"cards": [], "bots": {}, "totals": dict.fromkeys(BUCKETS, 0), "recent_done": []}


def summary(path: Path, now: int) -> dict:
    """``kanban`` object of ``GET /summary``; never raises."""
    try:
        conn, mode = open_readonly(path)
    except KanbanUnavailable as exc:
        return {"ok": False, "error": str(exc), "open_mode": None, **empty_board()}
    try:
        return {"ok": True, "error": None, "open_mode": mode, **read_board(conn, now)}
    except (sqlite3.Error, KanbanUnavailable) as exc:
        return {"ok": False, "error": f"kanban.db unreadable: {exc}", "open_mode": mode, **empty_board()}
    finally:
        conn.close()
