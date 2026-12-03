"""The card actions against the REAL ``hermes kanban`` CLI on a temporary board (tasks 5.1b, 5.1, 5.2).

Skipped unless ``hermes`` is on PATH. The board is pinned to ``tmp_path`` with ``HERMES_KANBAN_HOME`` (which
``hermes kanban --board default`` resolves to ``<HERMES_KANBAN_HOME>/kanban.db``) and ``HERMES_KANBAN_DB``; the
real board is never opened. Cards are created with ``create`` / ``block`` / ``request-review``; the actions then
run the exact argv the plugin uses, and ``show --json`` confirms the result and the recorded comment author.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess

import pytest

from mc_fixtures import load

HERMES = shutil.which("hermes")
pytestmark = pytest.mark.skipif(HERMES is None, reason="hermes CLI not on PATH")
actions = load("actions")
kanban_read = load("kanban_read")
ASK = "ASK: Merge or keep both editions?\nOPTIONS: keep-both=Keep both | merge=Merge\nRECOMMEND: keep-both"


def scrub_kanban_context(monkeypatch) -> list[str]:
    """Drop every variable that makes ``hermes kanban`` treat this process as a delegated child or a dispatcher
    worker (it then refuses mutations: "delegate_task child contexts cannot mutate Kanban"), or that pins it to
    another board: ``HERMES_DELEGATED_CHILD_CONTEXT``, every ``HERMES_KANBAN_*``, and
    ``HERMES_SESSION_SOURCE=kanban`` (the same set Hermes's ``agent.delegation_context.scrub_kanban_env`` drops).
    Both the ``cli()`` helper and the plugin's own action subprocesses inherit this scrubbed ``os.environ``."""
    removed = [name for name in os.environ
               if name == "HERMES_DELEGATED_CHILD_CONTEXT" or name.startswith("HERMES_KANBAN_")
               or name == "MC_KANBAN_DB"
               or (name == "HERMES_SESSION_SOURCE" and os.environ[name] == "kanban")]
    for name in removed:
        monkeypatch.delenv(name, raising=False)
    return removed


@pytest.fixture
def board(tmp_path, monkeypatch):
    home = tmp_path / "kanban-home"
    home.mkdir()
    scrub_kanban_context(monkeypatch)
    monkeypatch.setenv("HERMES_KANBAN_HOME", str(home))
    monkeypatch.setenv("HERMES_KANBAN_DB", str(home / "kanban.db"))
    monkeypatch.setenv("MC_HERMES_ROOT", str(tmp_path))
    monkeypatch.setenv("MC_HERMES_CLI", HERMES)
    monkeypatch.setattr(actions, "CLI_PREFIX", None)
    assert load("paths").kanban_db_path() == home / "kanban.db"
    return home


def test_scrub_removes_delegated_and_kanban_pins(monkeypatch):
    # A bot running this suite from a delegate_task child or a kanban worker carries these variables.
    monkeypatch.setenv("HERMES_DELEGATED_CHILD_CONTEXT", "1")
    monkeypatch.setenv("HERMES_KANBAN_TASK", "t_deadbeef")
    monkeypatch.setenv("HERMES_KANBAN_DB", "/elsewhere/kanban.db")
    monkeypatch.setenv("HERMES_KANBAN_RUN_ID", "7")
    monkeypatch.setenv("HERMES_SESSION_SOURCE", "kanban")
    monkeypatch.setenv("HERMES_HOME_UNRELATED_PROBE", "keep")
    scrub_kanban_context(monkeypatch)
    leftover = [n for n in os.environ if n == "HERMES_DELEGATED_CHILD_CONTEXT" or n.startswith("HERMES_KANBAN_")]
    assert leftover == []
    assert "HERMES_SESSION_SOURCE" not in os.environ
    assert os.environ["HERMES_HOME_UNRELATED_PROBE"] == "keep"


def cli(*args: str) -> str:
    proc = subprocess.run([HERMES, "kanban", "--board", "default", *args], capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=120, stdin=subprocess.DEVNULL)
    assert proc.returncode == 0, proc.stderr or proc.stdout
    return proc.stdout


def create(title: str, assignee: str = "librarian") -> str:
    return json.loads(cli("create", title, "--assignee", assignee, "--json"))["id"]


def show(task_id: str) -> dict:
    return json.loads(cli("show", task_id, "--json"))


def event_id(home, task_id: str, kinds=("blocked", "gave_up")) -> int:
    conn, _mode = kanban_read.open_readonly(home / "kanban.db")
    try:
        marks = ",".join("?" for _ in kinds)
        return conn.execute(f"SELECT MAX(id) FROM task_events WHERE task_id=? AND kind IN ({marks})",
                            (task_id, *kinds)).fetchone()[0]
    finally:
        conn.close()


def test_answer_reply_and_review_against_the_real_cli(board):
    # answer: DECISION comment (note starts with "-": passed after "--") then unblock
    card = create("MC integration: answer")
    cli("block", card, "--kind", "needs_input", ASK)
    assert os.path.exists(board / "kanban.db")
    blocked = event_id(board, card)
    result = actions.answer(card, {"event_id": blocked, "decision": "keep-both", "label": "Keep both",
                                   "note": "-keep the audiobook separate"})
    assert result == {"ok": True, "card": {"id": card, "status": "ready"}}
    shown = show(card)
    mason = [c for c in shown["comments"] if c["author"] == "mason"]
    assert [c["body"] for c in mason] == ["DECISION: keep-both (Keep both)\n\n-keep the audiobook separate"]
    assert shown["events"][-1]["kind"] == "unblocked"
    with pytest.raises(actions.ActionError) as info:  # a retry after success is stale, writes nothing
        actions.answer(card, {"event_id": blocked, "decision": "keep-both", "label": "Keep both"})
    assert info.value.status == 409

    # reply: comment only, the card stays blocked
    card = create("MC integration: reply")
    cli("block", card, "Free-text question for Mason.")
    actions.reply(card, {"event_id": event_id(board, card), "text": "Merge group 2 only."})
    shown = show(card)
    assert shown["task"]["status"] == "blocked"
    assert shown["comments"][-1] == {**shown["comments"][-1], "author": "mason", "body": "Merge group 2 only."}

    # review accept: note comment, then complete
    card = create("MC integration: accept", "dev")
    cli("request-review", card, "--summary", "RECOMMEND: accept\nDid the thing.")
    review = event_id(board, card, ("review_requested",))
    assert actions.review(card, {"event_id": review, "action": "accept", "note": "Looks good."})["card"] == {
        "id": card, "status": "done"}
    shown = show(card)
    assert (shown["comments"][-1]["author"], shown["comments"][-1]["body"]) == ("mason", "Looks good.")

    # review changes: comment, then reopen-review back to the implementer
    card = create("MC integration: changes", "dev")
    cli("request-review", card, "--summary", "impl")
    review = event_id(board, card, ("review_requested",))
    result = actions.review(card, {"event_id": review, "action": "changes"})
    assert result["card"]["status"] in ("ready", "todo")
    shown = show(card)
    assert (shown["comments"][-1]["author"], shown["comments"][-1]["body"]) == ("mason", "Changes requested")
    assert shown["events"][-1]["kind"] == "review_reopened" and shown["task"]["assignee"] == "dev"


def test_resume_against_the_real_cli(board):
    """revise-mission-control-ui D2: comment then unblock; ``ready`` with no open parent, ``todo`` with one; the
    summary's ``open_parents`` predicts which; a retry after success is stale and writes nothing."""
    reads_card = lambda card: next(c for c in kanban_read.summary(board / "kanban.db", 0)["cards"]  # noqa: E731
                                   if c["id"] == card)

    # Send & resume, no parents -> ready
    card = create("MC integration: resume")
    cli("block", card, "--kind", "needs_input", "Free-text question for Mason.")
    assert reads_card(card)["open_parents"] == 0
    blocked = event_id(board, card)
    result = actions.resume(card, {"event_id": blocked, "text": "-go ahead, merge group 2"})
    assert result == {"ok": True, "card": {"id": card, "status": "ready"}}
    shown = show(card)
    assert [(c["author"], c["body"]) for c in shown["comments"] if c["author"] == "mason"] == [
        ("mason", "-go ahead, merge group 2")]
    assert shown["events"][-1]["kind"] == "unblocked"
    with pytest.raises(actions.ActionError) as info:
        actions.resume(card, {"event_id": blocked, "text": "-go ahead, merge group 2"})
    assert info.value.status == 409
    assert len([c for c in show(card)["comments"] if c["author"] == "mason"]) == 1

    # Resume without reply, one open parent and one done parent -> todo, no comment
    parent = create("MC integration: open parent")
    done_parent = create("MC integration: done parent")
    cli("complete", done_parent, "--result", "done for the test")
    card = create("MC integration: resume gated")
    cli("block", card, "Waiting on Mason.")
    cli("link", parent, card)
    cli("link", done_parent, card)
    assert show(card)["task"]["status"] == "blocked"
    assert reads_card(card)["open_parents"] == 1
    result = actions.resume(card, {"event_id": event_id(board, card)})
    assert result == {"ok": True, "card": {"id": card, "status": "todo"}}
    assert [c for c in show(card)["comments"] if c["author"] == "mason"] == []
