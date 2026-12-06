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


def test_reply_with_unpaired_surrogate_is_422(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    assert _error(lambda: actions.reply("t_7a9e0b11", {"event_id": event_id, "text": "a\ud800b"}))[0] == 422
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


# --- resume (revise-mission-control-ui task 2.2) -------------------------------------------------------------

def _mason_comment(root, task_id, body, at):
    conn = sqlite3.connect(root / "kanban.db")
    conn.execute("INSERT INTO task_comments (task_id, author, body, created_at) VALUES (?,?,?,?)",
                 (task_id, "mason", body, at))
    conn.commit()
    conn.close()


def test_resume_with_text_comments_then_unblocks(hermes_root, fake_cli, monkeypatch):
    monkeypatch.setenv("HERMES_KANBAN_TASK", "t_worker")
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    result = actions.resume("t_7a9e0b11", {"event_id": event_id, "text": "  -merge group 2 only  "})
    assert result == {"ok": True, "card": {"id": "t_7a9e0b11", "status": "blocked"}}  # fake CLI changes nothing
    assert fake_cli.argvs() == [
        [*PREFIX, "comment", "t_7a9e0b11", "--author", "mason", "--", "-merge group 2 only"],
        [*PREFIX, "unblock", "t_7a9e0b11"],
    ]
    assert not any(call["worker_env"] for call in fake_cli.calls())


@pytest.mark.parametrize("extra", [{}, {"text": ""}, {"text": "   \n "}, {"text": None}])
def test_resume_without_text_only_unblocks(hermes_root, fake_cli, extra):
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    actions.resume("t_7a9e0b11", {"event_id": event_id, **extra})
    assert fake_cli.argvs() == [[*PREFIX, "unblock", "t_7a9e0b11"]]


def test_resume_on_gave_up_card_uses_the_gave_up_event(hermes_root, fake_cli):
    gave_up = _event(hermes_root, "t_9f8e7d6c", "gave_up")[0]
    actions.resume("t_9f8e7d6c", {"event_id": gave_up})
    assert [a[3] for a in fake_cli.argvs()] == ["unblock"]


@pytest.mark.parametrize(("task_id", "kind", "delta", "body"), [
    ("t_7a9e0b11", "blocked", 1, {"text": "hi"}),  # newer block event than the page saw
    ("t_7a9e0b11", "blocked", -1, {}),  # older event id, unblock only
    ("t_8a8b8c8d", "blocked", 0, {"text": "hi"}),  # same event id but the card is todo now
    ("t_4a4b4c4d", "review_requested", 0, {}),  # not blocked
])
def test_resume_stale_writes_nothing(hermes_root, fake_cli, task_id, kind, delta, body):
    event_id = _event(hermes_root, task_id, kind)[0] + delta
    status, err = _error(lambda: actions.resume(task_id, {"event_id": event_id, **body}))
    assert status == 409 and err["error"] == "stale" and set(err) == {"error", "status", "event_id"}
    assert fake_cli.argvs() == []


def test_resume_unknown_card_is_404(hermes_root, fake_cli):
    assert _error(lambda: actions.resume("t_nope0000", {"event_id": 1}))[1] == {"error": "not_found"}
    assert _error(lambda: actions.resume("../etc", {"event_id": 1, "text": "hi"}))[0] == 404
    assert fake_cli.argvs() == []


def test_resume_comment_failure_never_unblocks(hermes_root, fake_cli, monkeypatch):
    monkeypatch.setenv("MC_FAKE_FAIL", "comment")
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    status, body = _error(lambda: actions.resume("t_7a9e0b11", {"event_id": event_id, "text": "go"}))
    assert status == 502 and body["error"] == "cli_failed" and body["step"] == "comment" and body["code"] == 1
    assert [a[3] for a in fake_cli.argvs()] == ["comment"]


def test_resume_unblock_failure_is_502_after_the_comment(hermes_root, fake_cli, monkeypatch):
    monkeypatch.setenv("MC_FAKE_FAIL", "unblock")
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    status, body = _error(lambda: actions.resume("t_7a9e0b11", {"event_id": event_id, "text": "go"}))
    assert status == 502 and body["error"] == "cli_failed" and body["step"] == "unblock"
    assert [a[3] for a in fake_cli.argvs()] == ["comment", "unblock"]


def test_resume_without_text_unblock_failure(hermes_root, fake_cli, monkeypatch):
    monkeypatch.setenv("MC_FAKE_FAIL", "unblock")
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    status, body = _error(lambda: actions.resume("t_7a9e0b11", {"event_id": event_id}))
    assert status == 502 and body["step"] == "unblock"
    assert [a[3] for a in fake_cli.argvs()] == ["unblock"]


def test_resume_retry_after_failed_unblock_does_not_repeat_the_comment(hermes_root, fake_cli):
    """The first attempt's comment landed (the fake CLI does not write, so it is inserted here); the retry with
    the same text only unblocks."""
    event_id, at = _event(hermes_root, "t_7a9e0b11", "blocked")
    _mason_comment(hermes_root, "t_7a9e0b11", "go ahead", at + 60)
    actions.resume("t_7a9e0b11", {"event_id": event_id, "text": " go ahead "})
    assert fake_cli.argvs() == [[*PREFIX, "unblock", "t_7a9e0b11"]]


def test_resume_does_not_count_a_comment_from_before_the_block(hermes_root, fake_cli):
    event_id, at = _event(hermes_root, "t_7a9e0b11", "blocked")
    _mason_comment(hermes_root, "t_7a9e0b11", "go ahead", at - 3600)
    actions.resume("t_7a9e0b11", {"event_id": event_id, "text": "go ahead"})
    assert [a[3] for a in fake_cli.argvs()] == ["comment", "unblock"]


@pytest.mark.parametrize("body", [
    {},
    {"text": "hi"},
    {"event_id": "1"},
    {"event_id": 1.0},
    {"event_id": None},
    {"event_id": True},
    {"event_id": 1, "text": 5},
    {"event_id": 1, "text": "x" * 4001},
    {"event_id": 1, "text": "a\x00b"},
    {"event_id": 1, "text": "a\ud800b"},
    {"event_id": 1, "text": "hi", "extra": 1},
    {"event_id": 1, "decision": "yes"},
    ["not", "an", "object"],
])
def test_resume_validation(hermes_root, fake_cli, body):
    status, err = _error(lambda: actions.resume("t_7a9e0b11", body))
    assert status == 422 and err["error"] == "invalid" and isinstance(err["detail"], str)
    assert fake_cli.argvs() == []


def test_resume_text_at_the_limit_is_accepted(hermes_root, fake_cli):
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    actions.resume("t_7a9e0b11", {"event_id": event_id, "text": "  " + "x" * 4000 + "  "})
    assert fake_cli.argvs()[0][-1] == "x" * 4000


def test_resume_reads_status_after_the_write(hermes_root, fake_cli, monkeypatch):
    """The returned status is read back after unblock (here the fake CLI moves nothing; the real-CLI test shows
    ready and todo)."""
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]

    def fake_unblock(*args, **kwargs):
        conn = sqlite3.connect(hermes_root / "kanban.db")
        conn.execute("UPDATE tasks SET status='todo' WHERE id='t_7a9e0b11'")
        conn.commit()
        conn.close()

    monkeypatch.setattr(actions, "_step", fake_unblock)
    assert actions.resume("t_7a9e0b11", {"event_id": event_id}) == {
        "ok": True, "card": {"id": "t_7a9e0b11", "status": "todo"}}


def _acting_cli(root, monkeypatch, on_comment=None, delay=0.0):
    """Wrap the fake CLI so its verbs act on the board like the real one: a comment is stored (after ``delay``,
    widening any race) and unblock moves the card to ready. ``on_comment`` runs after the comment is stored."""
    real = actions._kanban

    def acting(verb, *args):
        proc = real(verb, *args)
        conn = sqlite3.connect(root / "kanban.db")
        try:
            if verb == "comment":
                time.sleep(delay)
                conn.execute("INSERT INTO task_comments (task_id, author, body, created_at) VALUES (?,?,?,?)",
                             (args[0], "mason", args[-1], int(time.time()) + 10**6))
                conn.commit()
                if on_comment is not None:
                    on_comment(conn, args[0])
                    conn.commit()
            elif verb == "unblock":
                conn.execute("UPDATE tasks SET status='ready' WHERE id=?", (args[0],))
                conn.commit()
        finally:
            conn.close()
        return proc

    monkeypatch.setattr(actions, "_kanban", acting)


def test_concurrent_resumes_comment_once_and_unblock_once(hermes_root, fake_cli, monkeypatch):
    import threading

    _acting_cli(hermes_root, monkeypatch, delay=0.3)
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    outcomes = []

    def go():
        try:
            outcomes.append(actions.resume("t_7a9e0b11", {"event_id": event_id, "text": "go ahead"})["ok"])
        except actions.ActionError as exc:
            outcomes.append(exc.status)

    threads = [threading.Thread(target=go) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(outcomes, key=str) == sorted([True, 409], key=str)
    assert [a[3] for a in fake_cli.argvs()] == ["comment", "unblock"]


def test_resume_rechecks_the_event_before_unblocking(hermes_root, fake_cli, monkeypatch):
    def new_block(conn, task_id):
        conn.execute("INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?,?,?,?,?)",
                     (task_id, None, "blocked", None, int(time.time()) + 2 * 10**6))

    _acting_cli(hermes_root, monkeypatch, on_comment=new_block)
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    status, body = _error(lambda: actions.resume("t_7a9e0b11", {"event_id": event_id, "text": "go ahead"}))
    assert status == 409 and body["error"] == "stale"
    assert [a[3] for a in fake_cli.argvs()] == ["comment"]
    conn = sqlite3.connect(hermes_root / "kanban.db")
    try:
        assert conn.execute("SELECT COUNT(*) FROM task_comments WHERE task_id=? AND body=?",
                            ("t_7a9e0b11", "go ahead")).fetchone()[0] == 1
    finally:
        conn.close()


def test_answer_recheck_conflict_says_the_comment_is_saved(hermes_root, fake_cli, monkeypatch):
    def new_block(conn, task_id):
        conn.execute("INSERT INTO task_events (task_id, run_id, kind, payload, created_at) VALUES (?,?,?,?,?)",
                     (task_id, None, "blocked", None, int(time.time()) + 2 * 10**6))

    _acting_cli(hermes_root, monkeypatch, on_comment=new_block)
    event_id = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    status, body = _error(lambda: actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "yes"}))
    assert status == 409
    assert body["error"] == "stale" and body["status"] == "blocked" and body["event_id"] != event_id
    assert body["step"] == "unblock" and body["comment_saved"] is True
    assert [a[3] for a in fake_cli.argvs()] == ["comment"]


def test_resume_recheck_unavailable_is_503_saying_the_comment_is_saved(hermes_root, fake_cli, monkeypatch):
    real_open = actions._kr.open_readonly
    opens = []

    def flaky_open(path):
        opens.append(path)
        if len(opens) == 2:
            raise actions._kr.KanbanUnavailable("locked")
        return real_open(path)

    _acting_cli(hermes_root, monkeypatch)
    monkeypatch.setattr(actions._kr, "open_readonly", flaky_open)
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    status, body = _error(lambda: actions.resume("t_7a9e0b11", {"event_id": event_id, "text": "go ahead"}))
    assert status == 503
    assert body["error"] == "kanban_unavailable" and body["step"] == "unblock" and body["comment_saved"] is True
    assert body["detail"]
    assert [a[3] for a in fake_cli.argvs()] == ["comment"]


def test_answer_recheck_query_error_is_503_saying_the_comment_is_saved(hermes_root, fake_cli, monkeypatch):
    real_get_task = actions._kr.get_task
    calls = []

    def flaky_get_task(conn, task_id):
        calls.append(task_id)
        if len(calls) == 2:
            raise sqlite3.OperationalError("no such table: tasks")
        return real_get_task(conn, task_id)

    _acting_cli(hermes_root, monkeypatch)
    monkeypatch.setattr(actions._kr, "get_task", flaky_get_task)
    event_id = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    status, body = _error(lambda: actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "yes",
                                                                 "note": "ship it"}))
    assert status == 503
    assert body["error"] == "kanban_unavailable" and body["step"] == "unblock" and body["comment_saved"] is True
    assert "no such table" in body["detail"]
    assert [a[3] for a in fake_cli.argvs()] == ["comment"]


def test_resume_without_text_recheck_errors_stay_plain(hermes_root, fake_cli, monkeypatch):
    real_open = actions._kr.open_readonly
    opens = []

    def flaky_open(path):
        opens.append(path)
        if len(opens) == 2:
            raise actions._kr.KanbanUnavailable("locked")
        return real_open(path)

    monkeypatch.setattr(actions._kr, "open_readonly", flaky_open)
    event_id = _event(hermes_root, "t_7a9e0b11", "blocked")[0]
    status, body = _error(lambda: actions.resume("t_7a9e0b11", {"event_id": event_id}))
    assert status == 503 and "step" not in body and "comment_saved" not in body
    assert fake_cli.argvs() == []


# --- in-process path (the 5-10 s Needs-you wait was two ~2 s CLI process starts per answer) ---------------------

def _fake_hermes_cli(monkeypatch, handler):
    """Install a fake ``hermes_cli.kanban`` (parser + command) and reset the in-process state."""
    import argparse
    import sys
    import types

    def build_parser(subparsers):
        p = subparsers.add_parser("kanban")
        p.add_argument("--board")
        p.add_argument("verb")
        p.add_argument("rest", nargs=argparse.REMAINDER)
        return p

    mod = types.SimpleNamespace(build_parser=build_parser, kanban_command=handler)
    pkg = types.ModuleType("hermes_cli")
    pkg.kanban = mod
    monkeypatch.setitem(sys.modules, "hermes_cli", pkg)
    monkeypatch.setitem(sys.modules, "hermes_cli.kanban", mod)
    monkeypatch.setattr(actions, "_inproc_state", {"tried": False, "mod": None, "parser": None})
    monkeypatch.setattr(actions, "CLI_PREFIX", None)
    monkeypatch.delenv("MC_HERMES_CLI", raising=False)
    monkeypatch.delenv("HERMES_KANBAN_TASK", raising=False)


def test_verbs_run_in_process_without_a_subprocess(monkeypatch):
    seen = []

    def handler(args):
        seen.append((args.board, args.verb, args.rest))
        print("done")
        return 0

    _fake_hermes_cli(monkeypatch, handler)

    def boom(*a, **k):
        raise AssertionError("a subprocess was started")

    monkeypatch.setattr(actions.subprocess, "run", boom)
    proc = actions._kanban("comment", "t_1", "--author", "mason", "--", "hi")
    assert proc.returncode == 0 and proc.stdout == "done\n"
    assert seen == [("default", "comment", ["t_1", "--author", "mason", "--", "hi"])]


def test_in_process_failure_carries_the_cli_message(monkeypatch):
    def handler(args):
        print("kanban: cannot unblock t_1", file=__import__("sys").stderr)
        return 1

    _fake_hermes_cli(monkeypatch, handler)
    with pytest.raises(actions.ActionError) as info:
        actions._step("unblock", "unblock", "t_1")
    assert info.value.status == 502 and "cannot unblock" in info.value.body["detail"]


def test_in_process_exception_is_a_failed_run_not_a_crash(monkeypatch):
    def handler(args):
        raise RuntimeError("db locked")

    _fake_hermes_cli(monkeypatch, handler)
    proc = actions._kanban("comment", "t_1", "--", "x")
    assert proc.returncode == 1 and "db locked" in proc.stderr


def test_worker_pin_or_missing_hermes_cli_falls_back_to_the_subprocess(monkeypatch):
    _fake_hermes_cli(monkeypatch, lambda args: 0)
    monkeypatch.setenv("HERMES_KANBAN_TASK", "t_worker")
    assert actions._use_inprocess() is False
    monkeypatch.delenv("HERMES_KANBAN_TASK")
    assert actions._use_inprocess() is True
    import sys
    monkeypatch.setitem(sys.modules, "hermes_cli.kanban", None)  # import now fails
    monkeypatch.setattr(actions, "_inproc_state", {"tried": False, "mod": None, "parser": None})
    assert actions._use_inprocess() is False


def test_in_process_answer_is_fast(hermes_root, monkeypatch):
    import time as _t
    _fake_hermes_cli(monkeypatch, lambda args: 0)
    event_id = _event(hermes_root, "t_3b3fb006", "blocked")[0]
    start = _t.perf_counter()
    actions.answer("t_3b3fb006", {"event_id": event_id, "decision": "keep-both", "label": "Keep both"})
    assert _t.perf_counter() - start < 0.5
