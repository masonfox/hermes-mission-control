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
import sqlite3
import subprocess

import pytest

from mc_fixtures import load

HERMES = shutil.which("hermes")
pytestmark = pytest.mark.skipif(HERMES is None, reason="hermes CLI not on PATH")
actions = load("actions")
ASK = "ASK: Merge or keep both editions?\nOPTIONS: keep-both=Keep both | merge=Merge\nRECOMMEND: keep-both"


@pytest.fixture
def board(tmp_path, monkeypatch):
    home = tmp_path / "kanban-home"
    home.mkdir()
    for name in ("HERMES_KANBAN_TASK", "HERMES_KANBAN_BOARD", "MC_KANBAN_DB"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("HERMES_KANBAN_HOME", str(home))
    monkeypatch.setenv("HERMES_KANBAN_DB", str(home / "kanban.db"))
    monkeypatch.setenv("MC_HERMES_ROOT", str(tmp_path))
    monkeypatch.setenv("MC_HERMES_CLI", HERMES)
    monkeypatch.setattr(actions, "CLI_PREFIX", None)
    assert load("paths").kanban_db_path() == home / "kanban.db"
    return home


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
    conn = sqlite3.connect(f"{(home / 'kanban.db').resolve().as_uri()}?mode=ro", uri=True)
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
