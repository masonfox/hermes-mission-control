"""Shared helpers for the backend tests (imported by ``conftest.py`` and the test modules).

The plugin modules are loaded exactly as the plugin host loads them: standalone files through
``importlib.util.spec_from_file_location`` (no package, plugin dir not on ``sys.path``). Every Hermes path is
redirected into ``tmp_path`` through ``MC_HERMES_ROOT`` / ``MC_KANBAN_DB``; the real ``~/.hermes`` (or
``%LOCALAPPDATA%\\hermes``) is never touched.
"""

from __future__ import annotations

import importlib.util
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DASHBOARD = ROOT / "dashboard"
FIXTURES = ROOT / "tests" / "fixtures"
NOW = 1796160000  # fixed clock for fixtures (2026-12-02T08:00:00Z)


def load(name: str):
    """A dashboard module under the same ``sys.modules`` name ``plugin_api._sibling`` uses."""
    module_name = f"hermes_mission_control_{name}"
    if module_name not in sys.modules:
        spec = importlib.util.spec_from_file_location(module_name, DASHBOARD / f"{name}.py")
        module = importlib.util.module_from_spec(spec)
        sys.modules[module_name] = module
        spec.loader.exec_module(module)
    return sys.modules[module_name]


def load_api():
    name = "hermes_dashboard_plugin_hermes-mission-control"
    if name not in sys.modules:
        spec = importlib.util.spec_from_file_location(name, DASHBOARD / "plugin_api.py")
        module = importlib.util.module_from_spec(spec)
        sys.modules[name] = module
        spec.loader.exec_module(module)
    return sys.modules[name]


# Copied from docs/research/kanban-and-cron.md 1.2 (the live schema of Hermes v0.23.6).
SCHEMA = """
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT, assignee TEXT, status TEXT NOT NULL,
    priority INTEGER DEFAULT 0, created_by TEXT, created_at INTEGER NOT NULL, started_at INTEGER,
    completed_at INTEGER, workspace_kind TEXT NOT NULL DEFAULT 'scratch', workspace_path TEXT,
    branch_name TEXT, project_id TEXT, claim_lock TEXT, claim_expires INTEGER, tenant TEXT,
    result TEXT, idempotency_key TEXT, consecutive_failures INTEGER NOT NULL DEFAULT 0,
    worker_pid INTEGER, worker_started_at INTEGER, last_failure_error TEXT,
    max_runtime_seconds INTEGER, last_heartbeat_at INTEGER, current_run_id INTEGER,
    workflow_template_id TEXT, current_step_key TEXT, skills TEXT,
    model_override TEXT, provider_override TEXT, reasoning_effort TEXT, max_retries INTEGER,
    goal_mode INTEGER NOT NULL DEFAULT 0, goal_max_turns INTEGER, session_id TEXT,
    block_kind TEXT, block_recurrences INTEGER NOT NULL DEFAULT 0,
    completion_contract TEXT
);
CREATE TABLE IF NOT EXISTS task_links (parent_id TEXT NOT NULL, child_id TEXT NOT NULL,
    PRIMARY KEY (parent_id, child_id));
CREATE TABLE IF NOT EXISTS task_comments (id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS task_events (id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL, run_id INTEGER, kind TEXT NOT NULL, payload TEXT,
    created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS task_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL,
    profile TEXT, step_key TEXT, status TEXT NOT NULL, claim_lock TEXT, claim_expires INTEGER,
    worker_pid INTEGER, worker_started_at INTEGER, max_runtime_seconds INTEGER,
    last_heartbeat_at INTEGER, started_at INTEGER NOT NULL, ended_at INTEGER, outcome TEXT,
    summary TEXT, metadata TEXT, error TEXT);
"""

H = 3600
D = 24 * H
ASK = ("ASK: Merge or keep both editions?\n"
       "OPTIONS: keep-both=Keep both, link as related | merge=Merge editions\n"
       "RECOMMEND: keep-both\n"
       "WHY: The Essential Kierkegaard is an anthology containing Fear and Trembling.\n\n"
       "Two records share an ISBN prefix.")

# (id, title, assignee, status, block_kind, created_at, extra)
CARDS = [
    ("t_3b3fb006", "Merge duplicate Kierkegaard editions", "librarian", "blocked", "needs_input", NOW - 5 * D, {}),
    ("t_5c1d2e30", "Grant NAS snapshot access", "ops", "blocked", "capability", NOW - 2 * D, {}),
    ("t_7a9e0b11", "Review merge preview groups", "Librarian", "blocked", None, NOW - 3 * D,
     {"session_id": "20261129_090000_aa11"}),
    ("t_1d2c3b4a", "Wait for upstream parser", "ops", "blocked", "dependency", NOW - 1 * D, {}),
    ("t_2e3f4a5b", "Retry flaky Plex scan", "dev", "blocked", "transient", NOW - 1 * D, {}),
    ("t_9f8e7d6c", "Rebuild search index", "dev", "blocked", None, NOW - 4 * D,
     {"last_failure_error": "worker crashed 3 times"}),
    ("t_4a4b4c4d", "Add cron health endpoint", "default", "review", None, NOW - 2 * D, {}),
    ("t_6e6f7071", "Re-scan library next Monday", "librarian", "scheduled", None, NOW - 2 * D, {}),
    ("t_8a8b8c8d", "Tag new audiobooks", "librarian", "todo", "needs_input", NOW - 6 * D, {}),
    ("t_0c0d0e0f", "Link related editions", "ops", "todo", None, NOW - 1 * D, {}),
    ("t_8e41c2a0", "Migrate Honcho DB backup to NAS snapshot", "ops", "running", None, NOW - 1 * D,
     {"started_at": NOW - 2 * H}),
    ("t_1a2b3c4d", "Rotate Tailscale keys", "ops", "ready", None, NOW - 3 * H, {}),
    ("t_5e6f7a8b", "Summarize weekly reading", "librarian", "done", None, NOW - 3 * D,
     {"completed_at": NOW - 1 * H}),
    ("t_0a1b2c3d", "Old cleanup", "librarian", "done", None, NOW - 40 * D, {"completed_at": NOW - 30 * D}),
    ("t_c0ffee00", "Unassigned idea", None, "triage", None, NOW - 1 * D, {}),
    ("t_dead0001", "Archived card", "ops", "archived", None, NOW - 9 * D, {}),
]


def build_board(path: Path, now: int = NOW) -> Path:
    """The fixture board: sanitized shapes of the live cards (design.md Context, spike S5)."""
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA journal_mode=WAL")  # the live file is WAL
    conn.executescript(SCHEMA)
    for task_id, title, assignee, status, kind, created, extra in CARDS:
        cols = {"id": task_id, "title": title, "assignee": assignee, "status": status, "block_kind": kind,
                "created_at": created, "created_by": "user", **extra}
        conn.execute(f"INSERT INTO tasks ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
                     list(cols.values()))

    def event(task_id, kind, payload, at, run_id=None):
        conn.execute("INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?,?,?,?,?)",
                     (task_id, run_id, kind, json.dumps(payload) if payload is not None else None, at))

    def comment(task_id, author, body, at):
        conn.execute("INSERT INTO task_comments (task_id, author, body, created_at) VALUES (?,?,?,?)",
                     (task_id, author, body, at))
        event(task_id, "commented", {"author": author, "len": len(body)}, at)

    for task_id, *_rest, created, _extra in CARDS:
        event(task_id, "created", {"status": "ready"}, created)
    # blocked on a person
    event("t_3b3fb006", "blocked", {"reason": ASK, "kind": "needs_input", "recurrences": 1,
                                    "source_status": "running"}, NOW - 5 * D + H)
    comment("t_3b3fb006", "librarian", f"BLOCKED: {ASK}", NOW - 5 * D + H)
    event("t_5c1d2e30", "blocked", {"reason": "Need Mason to grant snapshot access on the NAS.",
                                    "kind": "capability", "recurrences": 1, "source_status": "running"},
          NOW - 2 * D + H)
    event("t_7a9e0b11", "blocked", {"reason": "Preview done, nothing merged. Awaiting Mason's approval per group.",
                                    "kind": None, "recurrences": 1, "source_status": "running"}, NOW - 3 * D + H)
    # waiting on cards/time
    event("t_1d2c3b4a", "blocked", {"reason": "parser first", "kind": "dependency"}, NOW - 1 * D + H)
    event("t_2e3f4a5b", "blocked", {"reason": "Plex timed out", "kind": "transient"}, NOW - 1 * D + H)
    # parked by the failure breaker: an old block, an unblock, then gave_up (no new blocked event)
    event("t_9f8e7d6c", "blocked", {"reason": "old question", "kind": None}, NOW - 4 * D + H)
    event("t_9f8e7d6c", "unblocked", None, NOW - 4 * D + 2 * H)
    event("t_9f8e7d6c", "gave_up", {"failures": 3, "error": "worker crashed 3 times", "retry_status": "blocked"},
          NOW - 1 * D)
    conn.execute("INSERT INTO task_runs (task_id, profile, status, started_at, ended_at, outcome, metadata) "
                 "VALUES (?,?,?,?,?,?,?)", ("t_9f8e7d6c", "dev", "gave_up", NOW - 1 * D - H, NOW - 1 * D,
                                            "gave_up", json.dumps({"session_id": "20261201_070000_bb22"})))
    # review: short summary on the event, full one on the closing run
    conn.execute("INSERT INTO task_runs (task_id, profile, status, started_at, ended_at, outcome, summary) "
                 "VALUES (?,?,?,?,?,?,?)", ("t_4a4b4c4d", "dev", "review", NOW - 2 * D, NOW - 1 * D,
                                            "review_requested",
                                            "RECOMMEND: accept\nAdded GET /health; 12 tests pass."))
    event("t_4a4b4c4d", "review_requested", {"summary": "RECOMMEND: accept", "implementer": "default",
                                             "reviewer": None}, NOW - 1 * D)
    event("t_6e6f7071", "scheduled", {"reason": "next Monday"}, NOW - 2 * D + H)
    # stale kind on a todo card (status decides) and a todo gated by an open parent
    event("t_8a8b8c8d", "blocked", {"reason": "which tags?", "kind": "needs_input"}, NOW - 6 * D + H)
    event("t_8a8b8c8d", "unblocked", {"status": "todo"}, NOW - 5 * D)
    conn.execute("INSERT INTO task_links (parent_id, child_id) VALUES (?, ?)", ("t_3b3fb006", "t_0c0d0e0f"))
    conn.execute("INSERT INTO task_links (parent_id, child_id) VALUES (?, ?)", ("t_0a1b2c3d", "t_8a8b8c8d"))
    # active cards
    event("t_8e41c2a0", "claimed", None, NOW - 2 * H)
    comment("t_8e41c2a0", "ops", "Copied 3 of 5 snapshots\nmore detail", NOW - 30 * 60)
    event("t_1a2b3c4d", "promoted_manual", None, NOW - 2 * H)
    event("t_5e6f7a8b", "completed", {"summary": "done"}, NOW - 1 * H)
    event("t_0a1b2c3d", "completed", {"summary": "done"}, NOW - 30 * D)
    conn.commit()
    conn.close()
    return path


CRON_DEFAULT = {
    "jobs": [
        {"id": "a1b2c3d4e5f6", "name": "morning brief", "enabled": True, "state": "scheduled",
         "schedule": {"kind": "cron", "expr": "0 7 * * *", "display": "0 7 * * *"},
         "created_at": "2026-11-01T09:00:00-05:00", "last_run_at": "2026-12-02T07:00:03-05:00",
         "next_run_at": "2026-12-03T07:00:00-05:00", "last_status": "ok", "last_error": None,
         "last_delivery_error": None, "failure_streak": 0, "deliver": "inbox"},
        {"id": "b2c3d4e5f6a1", "name": "weekly review", "enabled": True,
         "schedule": {"kind": "cron", "expr": "0 9 * * 1", "display": "0 9 * * 1"},
         "created_at": "2026-11-01T09:00:00-05:00", "last_run_at": "2026-11-30T09:00:00-05:00",
         "next_run_at": "2026-12-07T09:00:00-05:00", "last_status": "delivery_failed",
         "last_delivery_error": "inbox write failed", "failure_streak": 0, "deliver": "local, INBOX"},
        {"id": "c3d4e5f6a1b2", "name": "hourly digest", "enabled": True,
         "schedule": {"kind": "cron", "expr": "0 7-22 * * *", "display": "0 7-22 * * *"},
         "created_at": "2026-11-01T09:00:00-05:00", "last_run_at": "2026-12-01T22:00:00-05:00",
         "next_run_at": "2026-12-02T07:00:00-05:00", "last_status": "ok", "failure_streak": 0,
         "deliver": "origin"},
        {"id": "d4e5f6a1b2c3", "name": "one-off reminder", "enabled": False, "state": "completed",
         "schedule": {"kind": "once", "run_at": "2026-12-01T12:00:00-05:00", "display": "once at 12:00"},
         "created_at": "2026-11-30T12:00:00-05:00", "last_run_at": "2026-12-01T12:00:01-05:00",
         "next_run_at": None, "last_status": "error", "last_error": "model timeout", "failure_streak": 1,
         "deliver": "inbox"},
    ],
    "updated_at": "2026-12-02T07:00:05-05:00",
}
CRON_OPS = {
    "jobs": [
        {"id": "e5f6a1b2c3d4", "name": "infra scout", "enabled": True, "state": "scheduled",
         "schedule": {"kind": "interval", "minutes": 240, "display": "every 240m"},
         "created_at": "2026-11-20T08:00:00+00:00", "last_run_at": "2026-12-02T05:00:00+00:00",
         "next_run_at": "2026-12-02T09:00:00+00:00", "last_status": "error", "last_error": "ssh: timeout",
         "last_delivery_error": None, "failure_streak": 1, "deliver": "inbox",
         "monitor_script": "scripts/infra.sh"},
        {"id": "f6a1b2c3d4e5", "name": "disk watch", "enabled": True, "state": "paused",
         "paused_at": "2026-12-01T10:00:00+00:00",
         "schedule": {"kind": "interval", "minutes": 10, "display": "every 10m"},
         "created_at": "2026-11-20T08:00:00+00:00", "last_run_at": None, "next_run_at": None,
         "last_status": None, "failure_streak": 0, "deliver": "bot-chat:ops"},
    ],
    "updated_at": "2026-12-02T05:00:01+00:00",
}
# librarian: the bare-list shape, written with a BOM
CRON_LIBRARIAN = [
    {"id": "0a1b2c3d4e5f", "name": "new books", "enabled": True,
     "schedule": {"kind": "cron", "expr": "30 6 * * *", "display": "30 6 * * *"},
     "created_at": "2026-11-15T06:30:00-05:00", "last_run_at": "2026-12-02T06:30:00-05:00",
     "next_run_at": "2026-12-03T06:30:00-05:00", "last_status": "ok", "failure_streak": 0, "deliver": "inbox"},
]


def build_root(root: Path) -> Path:
    """A Hermes root with default (root), dev (no jobs.json), librarian, ops profiles and the board."""
    root.mkdir(parents=True, exist_ok=True)
    build_board(root / "kanban.db")
    (root / "cron").mkdir()
    (root / "cron" / "jobs.json").write_text(json.dumps(CRON_DEFAULT, indent=2), encoding="utf-8")
    for name in ("dev", "librarian", "ops"):
        (root / "profiles" / name).mkdir(parents=True)
    (root / "profiles" / "ops" / "cron").mkdir()
    (root / "profiles" / "ops" / "cron" / "jobs.json").write_text(json.dumps(CRON_OPS), encoding="utf-8")
    (root / "profiles" / "librarian" / "cron").mkdir()
    (root / "profiles" / "librarian" / "cron" / "jobs.json").write_bytes(
        b"\xef\xbb\xbf" + json.dumps(CRON_LIBRARIAN).encode("utf-8"))
    (root / "profiles" / ".deleted").mkdir()  # tombstone dir: not a profile
    return root
