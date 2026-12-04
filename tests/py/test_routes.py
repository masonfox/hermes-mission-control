"""Route-level checks through FastAPI's TestClient: the thin ``plugin_api.py`` shell maps each route to its module
function and each error to the contract's status and body. Skipped where fastapi/httpx are not installed (the
logic itself is covered without them in the other test modules)."""

from __future__ import annotations

import json
import sqlite3

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")

from mc_fixtures import FIXTURES, NOW, load  # noqa: E402


def test_router_is_exported_with_sync_handlers(api):
    from fastapi import APIRouter

    assert isinstance(api.router, APIRouter)
    routes = {(r.path, tuple(sorted(r.methods))) for r in api.router.routes}
    assert routes == {("/summary", ("GET",)), ("/state", ("GET",)), ("/state", ("PUT",)),
                      ("/cards/{card_id}/answer", ("POST",)), ("/cards/{card_id}/reply", ("POST",)),
                      ("/cards/{card_id}/resume", ("POST",)), ("/cards/{card_id}/review", ("POST",))}
    import inspect

    assert not any(inspect.iscoroutinefunction(r.endpoint) for r in api.router.routes)


def test_get_summary(client):
    response = client.get("/summary")
    assert response.status_code == 200
    body = response.json()
    body["kanban"]["open_mode"] = "ro"
    assert body == json.loads((FIXTURES / "summary.sample.json").read_text(encoding="utf-8"))


def test_get_state_missing_and_corrupt(client, hermes_root):
    assert client.get("/state").json() == {"ok": True, "label": None, "state": {
        "version": 1, "snoozes": [], "archived": [], "last_visit_at": None}}
    path = hermes_root / "plugin-data" / "hermes-mission-control" / "state.json"
    path.parent.mkdir(parents=True)
    path.write_text("{oops", encoding="utf-8")
    assert client.get("/state").json()["label"] == "saved state unreadable"
    response = client.put("/state", json={"op": "set_last_visit", "at": NOW})
    assert response.status_code == 200 and response.json()["state"]["last_visit_at"] == NOW
    assert client.get("/state").json()["ok"] is True


def test_put_state_errors(client, monkeypatch):
    assert client.put("/state", json={"op": "nope"}).json() == {"error": "invalid", "detail": "unknown op"}
    assert client.put("/state", json={"op": "nope"}).status_code == 422
    assert client.put("/state", json=[1, 2]).status_code == 422  # FastAPI's own body validation
    store = load("state_store")

    def crash(src, dst):
        raise OSError("disk full")

    monkeypatch.setattr(store, "_replace", crash)
    response = client.put("/state", json={"op": "archive", "key": "report:d:x"})
    assert response.status_code == 500 and response.json()["error"] == "write_failed"


def test_put_state_prunes_done_cards(client):
    client.put("/state", json={"op": "snooze", "key": "card:t_5e6f7a8b", "until": NOW + 3600})
    state = client.put("/state", json={"op": "set_last_visit", "at": NOW}).json()["state"]
    assert state["snoozes"] == []  # t_5e6f7a8b is done


def _event_id(root, task_id, kind):
    conn = sqlite3.connect(root / "kanban.db")
    try:
        return conn.execute("SELECT MAX(id) FROM task_events WHERE task_id=? AND kind=?", (task_id, kind)).fetchone()[0]
    finally:
        conn.close()


def test_card_routes(client, hermes_root, fake_cli):
    blocked = _event_id(hermes_root, "t_3b3fb006", "blocked")
    response = client.post("/cards/t_3b3fb006/answer", json={"event_id": blocked, "decision": "merge",
                                                             "label": "Merge editions"})
    assert response.status_code == 200
    assert response.json() == {"ok": True, "card": {"id": "t_3b3fb006", "status": "blocked"}}
    assert [a[3] for a in fake_cli.argvs()] == ["comment", "unblock"]
    assert client.post("/cards/t_3b3fb006/answer", json={"event_id": blocked + 999, "decision": "yes"}
                       ).status_code == 409
    stale = client.post("/cards/t_3b3fb006/reply", json={"event_id": 1, "text": "hi"})
    assert stale.status_code == 409 and stale.json()["error"] == "stale"
    assert client.post("/cards/t_nope0000/reply", json={"event_id": 1, "text": "hi"}).json() == {"error": "not_found"}
    assert client.post("/cards/t_3b3fb006/reply", json={"event_id": blocked, "text": " "}).status_code == 422
    review = _event_id(hermes_root, "t_4a4b4c4d", "review_requested")
    response = client.post("/cards/t_4a4b4c4d/review", json={"event_id": review, "action": "changes"})
    assert response.status_code == 200
    assert fake_cli.argvs()[-2:] == [
        ["kanban", "--board", "default", "comment", "t_4a4b4c4d", "--author", "mason", "--", "Changes requested"],
        ["kanban", "--board", "default", "reopen-review", "t_4a4b4c4d"]]


def test_cli_failure_is_502(client, hermes_root, fake_cli, monkeypatch):
    monkeypatch.setenv("MC_FAKE_FAIL", "complete")
    review = _event_id(hermes_root, "t_4a4b4c4d", "review_requested")
    response = client.post("/cards/t_4a4b4c4d/review", json={"event_id": review, "action": "accept"})
    assert response.status_code == 502 and response.json()["step"] == "complete"


def test_resume_route(client, hermes_root, fake_cli, monkeypatch):
    blocked = _event_id(hermes_root, "t_7a9e0b11", "blocked")
    response = client.post("/cards/t_7a9e0b11/resume", json={"event_id": blocked, "text": " Go ahead. "})
    assert response.status_code == 200
    assert response.json() == {"ok": True, "card": {"id": "t_7a9e0b11", "status": "blocked"}}  # fake CLI
    assert fake_cli.argvs() == [
        ["kanban", "--board", "default", "comment", "t_7a9e0b11", "--author", "mason", "--", "Go ahead."],
        ["kanban", "--board", "default", "unblock", "t_7a9e0b11"]]
    assert client.post("/cards/t_7a9e0b11/resume", json={"event_id": blocked}).status_code == 200
    assert fake_cli.argvs()[-1] == ["kanban", "--board", "default", "unblock", "t_7a9e0b11"]
    stale = client.post("/cards/t_7a9e0b11/resume", json={"event_id": blocked + 999})
    assert stale.status_code == 409
    assert stale.json() == {"error": "stale", "status": "blocked", "event_id": blocked}
    assert client.post("/cards/t_nope0000/resume", json={"event_id": 1}).json() == {"error": "not_found"}
    invalid = client.post("/cards/t_7a9e0b11/resume", json={"event_id": blocked, "extra": 1})
    assert invalid.status_code == 422 and invalid.json()["error"] == "invalid"
    assert client.get("/cards/t_7a9e0b11/resume").status_code == 405
    monkeypatch.setenv("MC_FAKE_FAIL", "unblock")
    failed = client.post("/cards/t_7a9e0b11/resume", json={"event_id": blocked, "text": "Go ahead."})
    assert failed.status_code == 502
    assert {k: failed.json()[k] for k in ("error", "step", "code")} == {"error": "cli_failed", "step": "unblock",
                                                                      "code": 1}


def test_failed_cli_step_is_logged_for_gateway_log(client, hermes_root, fake_cli, monkeypatch, caplog):
    # A refused write used to leave nothing in the Hermes logs; the logger name routes to gateway.log (prefix
    # ``hermes_plugins``) and every WARNING reaches errors.log.
    monkeypatch.setenv("MC_FAKE_FAIL", "comment")
    blocked = _event_id(hermes_root, "t_7a9e0b11", "blocked")
    with caplog.at_level("WARNING", logger="hermes_plugins.hermes_mission_control"):
        response = client.post("/cards/t_7a9e0b11/resume", json={"event_id": blocked, "text": "Do both"})
    assert response.status_code == 502 and response.json()["step"] == "comment"
    text = "\n".join(f"{r.name} {r.levelname} {r.getMessage()}" for r in caplog.records)
    assert "hermes_plugins.hermes_mission_control WARNING" in text
    assert "step=comment" in text and "task_id=t_7a9e0b11" in text and "returncode=1" in text
    assert "status=502" in text and "error=cli_failed" in text


def test_conflict_and_invalid_are_logged_with_status(client, hermes_root, fake_cli, caplog):
    with caplog.at_level("WARNING", logger="hermes_plugins.hermes_mission_control"):
        assert client.post("/cards/t_7a9e0b11/resume", json={"event_id": 1, "text": "x"}).status_code == 409
    assert any("task_id=t_7a9e0b11" in r.getMessage() and "status=409" in r.getMessage() for r in caplog.records)


def test_cli_that_cannot_start_is_logged(hermes_root, monkeypatch, caplog):
    from mc_fixtures import load

    actions = load("actions")
    monkeypatch.setattr(actions, "CLI_PREFIX", ["/nonexistent/hermes"])
    with caplog.at_level("WARNING", logger="hermes_plugins.hermes_mission_control"):
        with pytest.raises(actions.ActionError):
            actions._step("comment", "comment", "t_abc12345", "--author", "mason", "--", "hi")
    assert any("step=comment" in r.getMessage() and "task_id=t_abc12345" in r.getMessage()
               and "FileNotFoundError" in r.getMessage() for r in caplog.records)
