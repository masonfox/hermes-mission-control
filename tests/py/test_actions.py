"""Card actions (tasks 5.1b, 5.1, 5.2) against a fake ``hermes`` that records argv: the stale-event check runs
first, the exact verbs and argv, retry safety, and errors. No fastapi needed (module functions directly)."""

from __future__ import annotations

import sqlite3
import time

import pytest

from mc_fixtures import load

actions = load("actions")
PREFIX = ["kanban", "--board", "default"]
DECISION = "DECISION: keep-both (Keep both, link as related)"


def _event(root, task_id, kind):
    conn = sqlite3.connect(root / "kanban.db")
    try:
        return conn.execute("SELECT id, created_at FROM task_events WHERE task_id=? AND kind=? ORDER BY id DESC",
                            (task_id, kind)).fetchone()
    finally:
        conn.close()


def _error(call):
    with pytest.raises(actions.ActionError) as info:
        call()
    return info.value.status, info.value.body


def test_answer_comments_then_unblocks(hermes_root, fake_cli, monkeypatch):
    monkeypatch.setenv("HERMES_KANBAN_TASK", "t_worker")  # a stray worker pin must not reach the CLI
    event_id = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    result = actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "keep-both",
                                           "label": "Keep both, link as related",
                                           "note": "  -keep the audiobook edition separate  "})
    assert result == {"ok": True, "card": {"id": "t_3b3fb006", "status": "blocked"}}  # fake CLI changes nothing
    assert fake_cli.argvs() == [
        [*PREFIX, "comment", "t_3b3fb006", "--author", "mason", "--",
         f"{DECISION}\n\n-keep the audiobook edition separate"],
        [*PREFIX, "unblock", "t_3b3fb006"],
    ]
    assert not any(call["worker_env"] for call in fake_cli.calls())


def test_answer_yes_no(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    actions.answer("t_7a9e0b11", {"event_id": event_id, "decision": "yes"})
    assert fake_cli.argvs()[0][-1] == "DECISION: yes"


def test_answer_on_gave_up_card_uses_the_gave_up_event(hermes_root, fake_cli):
    old_blocked = _event(hermes_root, "t_9f8e7d6c", "blocked")[0]
    status, body = _error(lambda: actions.answer("t_9f8e7d6c", {"event_id": old_blocked, "decision": "yes"}))
    assert status == 409 and body["error"] == "stale"
    gave_up = _event(hermes_root, "t_9f8e7d6c", "gave_up")[0]
    actions.answer("t_9f8e7d6c", {"event_id": gave_up, "decision": "yes"})
    assert [a[3] for a in fake_cli.argvs()] == ["comment", "unblock"]


def test_answer_retry_does_not_repeat_the_decision(hermes_root, fake_cli):
    event_id, at = _event(hermes_root, "t_3b3fb006", "blocked")
    conn = sqlite3.connect(hermes_root / "kanban.db")
    conn.execute("INSERT INTO task_comments (task_id, author, body, created_at) VALUES (?,?,?,?)",
                 ("t_3b3fb006", "mason", DECISION, at + 60))
    conn.commit()
    conn.close()
    actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "keep-both",
                                  "label": "Keep both, link as related"})
    assert fake_cli.argvs() == [[*PREFIX, "unblock", "t_3b3fb006"]]


def test_answer_does_not_count_a_decision_from_before_the_block(hermes_root, fake_cli):
    event_id, at = _event(hermes_root, "t_3b3fb006", "blocked")
    conn = sqlite3.connect(hermes_root / "kanban.db")
    conn.execute("INSERT INTO task_comments (task_id, author, body, created_at) VALUES (?,?,?,?)",
                 ("t_3b3fb006", "mason", DECISION, at - 3600))
    conn.commit()
    conn.close()
    actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "keep-both",
                                  "label": "Keep both, link as related"})
    assert [a[3] for a in fake_cli.argvs()] == ["comment", "unblock"]


@pytest.mark.parametrize(("task_id", "kind", "delta"), [
    ("t_3b3fb006", "blocked", 1),  # newer block event than the page saw
    ("t_8a8b8c8d", "blocked", 0),  # same event id but the card is todo now
    ("t_4a4b4c4d", "review_requested", 0),  # not blocked
])
def test_answer_stale_writes_nothing(hermes_root, fake_cli, task_id, kind, delta):
    event_id = _event(hermes_root, task_id, kind)[0] + delta
    status, body = _error(lambda: actions.answer(task_id, {"event_id": event_id, "decision": "yes"}))
    assert status == 409 and body["error"] == "stale"
    assert fake_cli.argvs() == []


def test_unknown_card_is_404(hermes_root, fake_cli):
    assert _error(lambda: actions.answer("t_nope0000", {"event_id": 1, "decision": "yes"}))[0] == 404
    assert _error(lambda: actions.reply("../etc", {"event_id": 1, "text": "hi"}))[0] == 404
    assert fake_cli.argvs() == []


def test_board_unavailable_is_503(hermes_root, fake_cli):
    (hermes_root / "kanban.db").unlink()
    assert _error(lambda: actions.answer("t_3b3fb006", {"event_id": 1, "decision": "yes"}))[0] == 503


@pytest.mark.parametrize("body", [
    {"event_id": 1},
    {"event_id": "1", "decision": "yes"},
    {"event_id": True, "decision": "yes"},
    {"event_id": 1, "decision": "Keep Both"},
    {"event_id": 1, "decision": "--force"},
    {"event_id": 1, "decision": "yes", "label": "x" * 61},
    {"event_id": 1, "decision": "yes", "label": "two\nlines"},
    {"event_id": 1, "decision": "yes", "note": "x" * 4001},
    {"event_id": 1, "decision": "yes", "note": "a\x00b"},
    {"event_id": 1, "decision": "yes", "extra": 1},
    ["not", "an", "object"],
])
def test_answer_validation(hermes_root, fake_cli, body):
    assert _error(lambda: actions.answer("t_3b3fb006", body))[0] == 422
    assert fake_cli.argvs() == []


def test_unblock_failure_is_502_with_step(hermes_root, fake_cli, monkeypatch):
    monkeypatch.setenv("MC_FAKE_FAIL", "unblock")
    event_id = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    status, body = _error(lambda: actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "yes"}))
    assert status == 502 and body["step"] == "unblock" and body["error"] == "cli_failed"


def test_comment_failure_stops_before_unblock(hermes_root, fake_cli, monkeypatch):
    monkeypatch.setenv("MC_FAKE_FAIL", "comment")
    event_id = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    status, body = _error(lambda: actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "yes"}))
    assert status == 502 and body["step"] == "comment"
    assert [a[3] for a in fake_cli.argvs()] == ["comment"]


def test_reply_is_comment_only(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    actions.reply("t_7a9e0b11", {"event_id": event_id, "text": " Merge group 2 only. "})
    assert fake_cli.argvs() == [[*PREFIX, "comment", "t_7a9e0b11", "--author", "mason", "--",
                                 "Merge group 2 only."]]


@pytest.mark.parametrize("text", ["", "   ", None])
def test_reply_empty_is_422(hermes_root, fake_cli, text):
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    assert _error(lambda: actions.reply("t_7a9e0b11", {"event_id": event_id, "text": text}))[0] == 422


def test_reply_with_nul_is_422(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    assert _error(lambda: actions.reply("t_7a9e0b11", {"event_id": event_id, "text": "a\x00b"}))[0] == 422
    assert fake_cli.argvs() == []


def test_reply_stale(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    assert _error(lambda: actions.reply("t_7a9e0b11", {"event_id": event_id - 1, "text": "hi"}))[0] == 409


def test_review_accept(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_4a4b4c4d", "review_requested")[0]
    actions.review("t_4a4b4c4d", {"event_id": event_id, "action": "accept"})
    assert fake_cli.argvs() == [[*PREFIX, "complete", "t_4a4b4c4d"]]


def test_review_accept_with_note(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_4a4b4c4d", "review_requested")[0]
    actions.review("t_4a4b4c4d", {"event_id": event_id, "action": "accept", "note": "Nice."})
    assert fake_cli.argvs() == [[*PREFIX, "comment", "t_4a4b4c4d", "--author", "mason", "--", "Nice."],
                                [*PREFIX, "complete", "t_4a4b4c4d"]]


@pytest.mark.parametrize(("note", "text"), [(None, "Changes requested"), ("Add a test.", "Add a test.")])
def test_review_changes(hermes_root, fake_cli, note, text):
    event_id = _event(hermes_root, "t_4a4b4c4d", "review_requested")[0]
    body = {"event_id": event_id, "action": "changes", **({"note": note} if note else {})}
    actions.review("t_4a4b4c4d", body)
    assert fake_cli.argvs() == [[*PREFIX, "comment", "t_4a4b4c4d", "--author", "mason", "--", text],
                                [*PREFIX, "reopen-review", "t_4a4b4c4d"]]


def test_review_stale_or_not_in_review(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_4a4b4c4d", "review_requested")[0]
    assert _error(lambda: actions.review("t_4a4b4c4d", {"event_id": event_id + 1, "action": "accept"}))[0] == 409
    blocked = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    assert _error(lambda: actions.review("t_3b3fb006", {"event_id": blocked, "action": "accept"}))[0] == 409
    assert _error(lambda: actions.review("t_4a4b4c4d", {"event_id": event_id, "action": "merge"}))[0] == 422
    assert fake_cli.argvs() == []


def test_cli_timeout_is_502(hermes_root, fake_cli, monkeypatch):
    import subprocess

    def slow(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd="hermes", timeout=actions.CLI_TIMEOUT_S)

    monkeypatch.setattr(actions.subprocess, "run", slow)
    event_id = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    status, body = _error(lambda: actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "yes"}))
    assert status == 502 and body["step"] == "comment"


def test_unlisted_verb_is_refused_at_runtime(hermes_root, fake_cli):
    for verb in ("block", "archive", "request-changes", "create", "assign", "list"):
        with pytest.raises(ValueError):
            actions._kanban(verb, "t_3b3fb006")
    assert fake_cli.argvs() == []


def test_default_cli_is_the_host_interpreter(monkeypatch):
    import sys

    monkeypatch.setattr(actions, "CLI_PREFIX", None)
    monkeypatch.delenv("MC_HERMES_CLI", raising=False)
    assert actions._cli_prefix() == [sys.executable, "-m", "hermes_cli.main"]
    monkeypatch.setenv("MC_HERMES_CLI", "/opt/hermes/bin/hermes")
    assert actions._cli_prefix() == ["/opt/hermes/bin/hermes"]


def test_check_uses_a_read_only_connection(hermes_root, fake_cli):
    """The conflict check never changes the database file."""
    before = (hermes_root / "kanban.db").read_bytes()
    time.sleep(0.01)
    event_id = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "yes"})
    assert (hermes_root / "kanban.db").read_bytes() == before
