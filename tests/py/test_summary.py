"""The ``GET /summary`` payload on the fixture board and profiles (tasks 4.1, 4.2, 4.5), built by
``reads.build_summary`` directly (no fastapi needed; the route itself is covered in ``test_routes.py``)."""

from __future__ import annotations

import json
import os
import sqlite3

import pytest

from mc_fixtures import ASK, D, FIXTURES, H, NOW, load

reads = load("reads")


@pytest.fixture
def summary(hermes_root):
    return lambda: reads.build_summary(NOW)

SAMPLE = FIXTURES / "summary.sample.json"


def test_summary_shape(summary):
    body = summary()
    assert body["version"] == 1
    assert body["generated_at"] == NOW
    assert body["profiles"] == ["default", "dev", "librarian", "ops"]
    assert body["kanban"]["ok"] is True and body["kanban"]["error"] is None
    assert body["kanban"]["open_mode"] in ("ro", "query_only", "immutable")


def test_totals_never_double_count(summary):
    kanban = summary()["kanban"]
    assert kanban["totals"] == {"running": 1, "ready": 1, "todo": 1, "triage": 1, "scheduled": 1, "review": 1,
                                "blocked_person": 4, "waiting_cards_time": 3, "done": 2}
    # every non-archived card is in exactly one bucket
    assert sum(kanban["totals"].values()) == 15


def test_bots(summary):
    bots = summary()["kanban"]["bots"]
    assert sorted(bots) == ["default", "dev", "librarian", "ops"]  # "Librarian" normalized; unassigned only in totals
    zero = {"running": 0, "ready": 0, "todo": 0, "triage": 0, "scheduled": 0, "review": 0, "blocked_person": 0,
            "waiting_cards_time": 0, "done": 0}
    assert {k: v for k, v in bots["librarian"].items() if k != "active"} == {
        **zero, "blocked_person": 2, "scheduled": 1, "todo": 1, "done": 2}
    assert {k: v for k, v in bots["ops"].items() if k != "active"} == {
        **zero, "blocked_person": 1, "waiting_cards_time": 2, "running": 1, "ready": 1}
    assert {k: v for k, v in bots["dev"].items() if k != "active"} == {
        **zero, "blocked_person": 1, "waiting_cards_time": 1}
    assert bots["default"]["review"] == 1
    assert bots["ops"]["active"] == [
        {"id": "t_8e41c2a0", "title": "Migrate Honcho DB backup to NAS snapshot", "status": "running",
         "latest": "Copied 3 of 5 snapshots", "since": NOW - 2 * H},
        {"id": "t_1a2b3c4d", "title": "Rotate Tailscale keys", "status": "ready", "latest": "promoted_manual",
         "since": NOW - 2 * H},
    ]
    assert bots["librarian"]["active"] == []


def test_needs_you_cards_follow_the_inclusion_rule(summary):
    cards = summary()["kanban"]["cards"]
    assert [c["id"] for c in cards] == ["t_3b3fb006", "t_7a9e0b11", "t_5c1d2e30", "t_4a4b4c4d", "t_9f8e7d6c"]
    by_id = {c["id"]: c for c in cards}
    ask = by_id["t_3b3fb006"]
    assert ask["status"] == "blocked" and ask["block_kind"] == "needs_input"
    assert ask["reason"] == ASK and ask["since"] == NOW - 5 * D + H and isinstance(ask["event_id"], int)
    assert by_id["t_5c1d2e30"]["block_kind"] == "capability"
    untyped = by_id["t_7a9e0b11"]
    assert untyped["block_kind"] is None and untyped["assignee"] == "librarian"
    assert untyped["session_id"] == "20261129_090000_aa11"
    parked = by_id["t_9f8e7d6c"]  # gave_up: the newest block-ish event is gave_up, not the old blocked one
    assert parked["reason"] == "worker crashed 3 times" and parked["since"] == NOW - 1 * D
    assert parked["session_id"] == "20261201_070000_bb22"  # from the latest run's metadata
    review = by_id["t_4a4b4c4d"]
    assert review["status"] == "review" and review["reason"] == "RECOMMEND: accept"
    assert review["review_summary_full"] == "RECOMMEND: accept\nAdded GET /health; 12 tests pass."
    for excluded in ("t_1d2c3b4a", "t_2e3f4a5b", "t_6e6f7071", "t_8a8b8c8d", "t_0c0d0e0f", "t_dead0001"):
        assert excluded not in by_id


def test_event_ids_are_the_latest_block_and_review_events(summary, hermes_root):
    cards = {c["id"]: c for c in summary()["kanban"]["cards"]}
    conn = sqlite3.connect(hermes_root / "kanban.db")
    gave_up = conn.execute("SELECT id FROM task_events WHERE task_id='t_9f8e7d6c' AND kind='gave_up'").fetchone()[0]
    review = conn.execute("SELECT id FROM task_events WHERE task_id='t_4a4b4c4d' AND kind='review_requested'"
                          ).fetchone()[0]
    conn.close()
    assert cards["t_9f8e7d6c"]["event_id"] == gave_up
    assert cards["t_4a4b4c4d"]["event_id"] == review


def test_open_parents_default_to_zero(summary):
    """No Needs-you card on the fixture board has a parent link (t_3b3fb006 is a parent, not a child)."""
    cards = summary()["kanban"]["cards"]
    assert cards and all(c["open_parents"] == 0 for c in cards)


def test_open_parents_count_only_unfinished_parents(summary, hermes_root):
    """One todo parent + one done parent = 1; an archived parent and a link to a missing card do not count."""
    conn = sqlite3.connect(hermes_root / "kanban.db")
    conn.executemany("INSERT INTO task_links (parent_id, child_id) VALUES (?, ?)", [
        ("t_0c0d0e0f", "t_7a9e0b11"),  # todo
        ("t_5e6f7a8b", "t_7a9e0b11"),  # done
        ("t_dead0001", "t_7a9e0b11"),  # archived
        ("t_gone0000", "t_7a9e0b11"),  # missing
        ("t_8e41c2a0", "t_4a4b4c4d"),  # running parent of the review card
        ("t_c0ffee00", "t_4a4b4c4d"),  # triage
    ])
    conn.commit()
    conn.close()
    kanban = summary()["kanban"]
    counts = {c["id"]: c["open_parents"] for c in kanban["cards"]}
    assert counts == {"t_3b3fb006": 0, "t_7a9e0b11": 1, "t_5c1d2e30": 0, "t_4a4b4c4d": 2, "t_9f8e7d6c": 0}
    # a blocked card stays in blocked_person whatever its parents; the todo gating is unchanged
    assert kanban["totals"]["blocked_person"] == 4 and kanban["totals"]["waiting_cards_time"] == 3


def test_open_parents_without_a_links_table(hermes_root):
    kr = load("kanban_read")
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute("CREATE TABLE tasks (id, title, status, block_kind, created_at)")
    conn.execute("CREATE TABLE task_events (id INTEGER PRIMARY KEY, task_id, kind, payload, created_at)")
    conn.execute("CREATE TABLE task_comments (id INTEGER PRIMARY KEY, task_id, body)")
    conn.execute("CREATE TABLE task_runs (id INTEGER PRIMARY KEY, task_id, outcome, summary, metadata)")
    conn.execute("INSERT INTO tasks VALUES ('t_1', 'x', 'blocked', NULL, ?)", (NOW,))
    try:
        board = kr.read_board(conn, NOW)
    finally:
        conn.close()
    assert [c["open_parents"] for c in board["cards"]] == [0]


def test_recent_done(summary):
    recent = summary()["kanban"]["recent_done"]
    assert recent == [{"id": "t_5e6f7a8b", "title": "Summarize weekly reading", "assignee": "librarian",
                       "completed_at": NOW - H}]


def test_missing_board_is_a_labeled_gap(summary, hermes_root):
    os.remove(hermes_root / "kanban.db")
    body = summary()
    assert body["kanban"]["ok"] is False and body["kanban"]["error"] == "kanban.db not found"
    assert body["kanban"]["cards"] == [] and body["kanban"]["bots"] == {}
    assert body["kanban"]["open_mode"] is None
    assert [p["profile"] for p in body["cron"]] == ["default", "dev", "librarian", "ops"]  # cron still served


def test_corrupt_board_is_a_labeled_gap(summary, hermes_root):
    (hermes_root / "kanban.db").write_bytes(b"not a database at all" * 100)
    body = summary()
    assert body["kanban"]["ok"] is False and "unreadable" in body["kanban"]["error"]
    assert body["cron"][0]["state"] == "ok"


def test_cron_failure_does_not_fail_the_payload(summary, hermes_root):
    (hermes_root / "profiles" / "ops" / "cron" / "jobs.json").write_text("{not json", encoding="utf-8")
    body = summary()
    ops = next(p for p in body["cron"] if p["profile"] == "ops")
    assert ops["state"] == "unreadable" and ops["jobs"] == [] and ops["error"]
    assert body["kanban"]["ok"] is True


def test_summary_matches_the_shared_sample(summary):
    """``tests/fixtures/summary.sample.json`` is consumed by the TypeScript guards; regenerate it with
    ``MC_UPDATE_FIXTURES=1 python -m pytest tests/py/test_summary.py``."""
    body = summary()
    body["kanban"]["open_mode"] = "ro"  # platform dependent (carry-in a); the read-only tests cover it
    if os.environ.get("MC_UPDATE_FIXTURES"):
        SAMPLE.write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8", newline="\n")
    assert json.loads(SAMPLE.read_text(encoding="utf-8")) == body


def test_board_read_is_set_based_and_keeps_active_and_done_semantics(hermes_root):
    """Event times for active fallbacks come from one grouped query, done history is counted in SQL, and the
    per-bot top three keep the documented order (running first, newest first, id tie-break)."""
    kr = load("kanban_read")
    db = hermes_root / "kanban.db"
    writer = sqlite3.connect(db)
    for n in range(40):
        writer.execute("INSERT INTO tasks (id, title, assignee, status, created_at, created_by) "
                       "VALUES (?, ?, 'Bulk', 'ready', ?, 'user')", (f"t_r{n:04d}", f"ready {n}", NOW - D))
        writer.execute("INSERT INTO task_events (task_id, kind, created_at) VALUES (?, 'promoted', ?)",
                       (f"t_r{n:04d}", NOW - 1000 + (n % 5)))
        writer.execute("INSERT INTO tasks (id, title, assignee, status, created_at, completed_at, created_by) "
                       "VALUES (?, ?, ' bulk ', 'done', ?, ?, 'user')",
                       (f"t_d{n:04d}", f"old {n}", NOW - 90 * D, NOW - 60 * D))
    writer.commit()
    writer.close()
    conn, _mode = kr.open_readonly(db)
    statements = []
    conn.set_trace_callback(statements.append)
    try:
        board = kr.read_board(conn, NOW)
    finally:
        conn.close()
    event_time_reads = [s for s in statements if "MAX(created_at)" in s]
    assert len(event_time_reads) == 1, event_time_reads
    bulk = board["bots"]["bulk"]
    assert bulk["ready"] == 40 and bulk["done"] == 40
    assert board["totals"]["done"] == 42 and board["totals"]["ready"] == 41
    assert [c["id"] for c in bulk["active"]] == ["t_r0004", "t_r0009", "t_r0014"]
    assert all(c["since"] == NOW - 996 and c["latest"] == "promoted" for c in bulk["active"])
    assert [r["id"] for r in board["recent_done"]] == ["t_5e6f7a8b"]


def test_board_read_uses_one_snapshot_across_statements(hermes_root, monkeypatch):
    """A writer completing a running card between the task SELECT and the done/recent SELECTs must not make that
    card count both as running and as done: every board statement shares one read transaction."""
    kr = load("kanban_read")
    db = hermes_root / "kanban.db"
    original = kr._tasks

    def tasks_then_complete(conn):
        rows = original(conn)
        writer = sqlite3.connect(db, timeout=1)
        writer.execute("UPDATE tasks SET status = 'done', completed_at = ? WHERE id = 't_8e41c2a0'", (NOW - 60,))
        writer.commit()
        writer.close()
        return rows

    monkeypatch.setattr(kr, "_tasks", tasks_then_complete)
    conn, _mode = kr.open_readonly(db)
    try:
        board = kr.read_board(conn, NOW)
        assert not conn.in_transaction
    finally:
        conn.close()
    assert board["totals"]["running"] == 1 and board["totals"]["done"] == 2
    assert "t_8e41c2a0" not in [r["id"] for r in board["recent_done"]]


@pytest.mark.parametrize("columns", ["id, status", "id, status, completed_at"])
def test_board_read_tolerates_missing_task_columns(columns):
    """Absent optional columns read as NULL in every board query: a done task without an assignee column counts
    as unassigned, and a recent completion without title/assignee still appears."""
    kr = load("kanban_read")
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute(f"CREATE TABLE tasks ({columns})")
    values = ("t_1", "done", NOW - 60)[: len(columns.split(","))]
    conn.execute(f"INSERT INTO tasks VALUES ({', '.join('?' for _ in values)})", values)
    try:
        board = kr.read_board(conn, NOW)
    finally:
        conn.close()
    assert board["totals"]["done"] == 1 and board["bots"] == {}
    expected = [{"id": "t_1", "title": "", "assignee": None, "completed_at": NOW - 60}] if "completed_at" in columns else []
    assert board["recent_done"] == expected


class _CountingConn:
    """Delegates to a connection, recording each recent-completion statement with its parameters and the rows
    read from it."""

    def __init__(self, conn):
        self._conn, self.recent_rows, self.recent_calls = conn, 0, []

    def __getattr__(self, name):
        return getattr(self._conn, name)

    def execute(self, sql, *args):
        cursor = self._conn.execute(sql, *args)
        if "completed_at" in sql and "status = 'done'" in sql and "COUNT" not in sql:
            self.recent_calls.append((sql, args[0] if args else ()))
            return _CountingCursor(self, cursor)
        return cursor


class _CountingCursor:
    def __init__(self, owner, cursor):
        self._owner, self._cursor = owner, cursor

    def __iter__(self):
        for row in self._cursor:
            self._owner.recent_rows += 1
            yield row

    def fetchall(self):
        return list(self)


def _read_counting(kr, db):
    conn, _mode = kr.open_readonly(db)
    counting = _CountingConn(conn)
    try:
        return kr.read_board(counting, NOW), counting
    finally:
        conn.close()


def test_recent_done_is_ordered_and_capped_before_materializing(hermes_root):
    """A burst of completions in the window: SQLite sorts under a bound LIMIT of RECENT_DONE_MAX (a top-N sort,
    never the whole window), newest first with id tie-breaks on integer seconds, numeric-text timestamps
    normalized as before."""
    kr = load("kanban_read")
    db = hermes_root / "kanban.db"
    writer = sqlite3.connect(db)
    for n in range(300):
        completed = NOW - 100 - n // 2  # pairs tie on the same integer second
        value = f"{completed}.5" if n % 3 == 0 else completed
        writer.execute("INSERT INTO tasks (id, title, assignee, status, created_at, completed_at, created_by) "
                       "VALUES (?, 'burst', 'ops', 'done', ?, ?, 'user')", (f"t_b{299 - n:04d}", NOW - D, value))
    writer.commit()
    expected = sorted(
        ((int(float(c)), i) for i, c in writer.execute(
            "SELECT id, completed_at FROM tasks WHERE status = 'done' AND completed_at IS NOT NULL")
         if int(float(c)) >= NOW - kr.RECENT_DONE_WINDOW_S),
        key=lambda x: (-x[0], x[1]))[:kr.RECENT_DONE_MAX]
    writer.close()
    board, counting = _read_counting(kr, db)
    assert [(r["completed_at"], r["id"]) for r in board["recent_done"]] == expected
    assert counting.recent_rows <= kr.RECENT_DONE_MAX
    assert len(counting.recent_calls) == 1
    sql, params = counting.recent_calls[0]
    assert "LIMIT ?" in sql and params[1] == kr.RECENT_DONE_MAX


def test_recent_done_reads_another_bounded_page_only_when_rows_are_skipped(hermes_root):
    """Rows SQLite ranks in the window but Python rejects (text with a numeric prefix, an infinite REAL) leave the
    first page short: the next page is read, still under the same LIMIT, and the cap is filled with valid rows."""
    kr = load("kanban_read")
    db = hermes_root / "kanban.db"
    writer = sqlite3.connect(db)
    for n in range(5):  # newest by SQLite's CAST ordering, but unparseable by float()
        writer.execute("INSERT INTO tasks (id, title, assignee, status, created_at, completed_at, created_by) "
                       "VALUES (?, 'bad', 'ops', 'done', ?, ?, 'user')", (f"t_x{n}", NOW - D, f"{NOW - 10}abc"))
    writer.execute("INSERT INTO tasks (id, title, assignee, status, created_at, completed_at, created_by) "
                   "VALUES ('t_inf', 'inf', 'ops', 'done', ?, 1e999, 'user')", (NOW - D,))
    for n in range(kr.RECENT_DONE_MAX + 10):
        writer.execute("INSERT INTO tasks (id, title, assignee, status, created_at, completed_at, created_by) "
                       "VALUES (?, 'ok', 'ops', 'done', ?, ?, 'user')", (f"t_g{n:04d}", NOW - D, NOW - 100 - n))
    writer.commit()
    writer.close()
    board, counting = _read_counting(kr, db)
    ids = [r["id"] for r in board["recent_done"]]
    assert ids == [f"t_g{n:04d}" for n in range(kr.RECENT_DONE_MAX)]
    assert len(counting.recent_calls) == 2
    assert all("LIMIT ?" in sql and params[1] == kr.RECENT_DONE_MAX for sql, params in counting.recent_calls)
    assert counting.recent_rows <= 2 * kr.RECENT_DONE_MAX
