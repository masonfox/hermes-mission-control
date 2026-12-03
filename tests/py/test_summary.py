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
