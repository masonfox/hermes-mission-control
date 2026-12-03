"""The state file behind GET /state and PUT /state (tasks 4.3, 5.3, 5.4): validation, limits, pruning,
locking, atomic replace, interrupted writes and corrupt files. Module functions are called directly (no fastapi);
the routes are covered in ``test_routes.py``."""

from __future__ import annotations

import json
import threading

import pytest

from mc_fixtures import D, FIXTURES, NOW, load

store = load("state_store")
reads = load("reads")


class Api:
    """The two state routes as plain calls: (status, body)."""

    def __init__(self, root):
        self.path = _path(root)

    def get(self):
        return reads.read_state()

    def put(self, body):
        try:
            return 200, store.apply_op(self.path, body, NOW, reads.card_statuses)
        except store.StateError as exc:
            return 422, {"error": "invalid", "detail": str(exc)}


@pytest.fixture
def client(hermes_root):
    return Api(hermes_root)
STATE_SAMPLE = FIXTURES / "state.sample.json"


def _path(root):
    return root / "plugin-data" / "hermes-mission-control" / "state.json"


def test_missing_file_is_empty_and_unlabeled(client, hermes_root):
    assert client.get() == {"ok": True, "label": None, "state": store.empty_state()}
    assert not (hermes_root / "plugin-data").exists()  # a read never creates the directory


@pytest.mark.parametrize("content", [
    "{not json", "[]", '{"version": 2, "snoozes": [], "archived": []}',
    '{"version": 1, "snoozes": [{"key": "bogus", "until": 1}], "archived": []}',
    '{"version": 1, "snoozes": [], "archived": [], "extra": 1}',
    '{"version": 1, "snoozes": [{"key": "card:t_1", "until": 1e400}], "archived": []}',
    '{"version": 1, "snoozes": [], "archived": [], "last_visit_at": 1e400}',
    '{"version": 1, "snoozes": [], "archived": [], "last_visit_at": NaN}',
    '{"version": 1, "snoozes": [{"key": "card:t_1", "until": 1%s}], "archived": []}' % ("0" * 400),
    '{"version": 1, "snoozes": [], "archived": [], "last_visit_at": 1%s}' % ("0" * 400),
])
def test_corrupt_file_is_labeled_and_replaced_by_a_write(client, hermes_root, content):
    path = _path(hermes_root)
    path.parent.mkdir(parents=True)
    path.write_text(content, encoding="utf-8")
    assert client.get() == {"ok": False, "label": "saved state unreadable",
                                           "state": store.empty_state()}
    assert path.read_text(encoding="utf-8") == content  # the read left it alone
    status, response = client.put({"op": "archive", "key": "report:default:20261203_070000_abcd"})
    assert status == 200
    assert response["state"]["archived"] == ["report:default:20261203_070000_abcd"]
    assert client.get()["ok"] is True
    store.validate_state(json.loads(path.read_text(encoding="utf-8")))


def test_oversized_file_is_unreadable(client, hermes_root):
    path = _path(hermes_root)
    path.parent.mkdir(parents=True)
    path.write_text(" " * (store.MAX_BYTES + 1), encoding="utf-8")
    assert client.get()["label"] == "saved state unreadable"


def test_operations_round_trip(client):
    def put(body):
        status, response = client.put(body)
        assert status == 200, response
        return response["state"]

    put({"op": "snooze", "key": "card:t_3b3fb006", "until": NOW + D})
    put({"op": "snooze", "key": "approval:ops:s1:r1", "until": NOW + 2 * D})
    state = put({"op": "snooze", "key": "card:t_3b3fb006", "until": NOW + 3 * D})  # re-snooze replaces
    assert state["snoozes"] == [{"key": "approval:ops:s1:r1", "until": NOW + 2 * D},
                                {"key": "card:t_3b3fb006", "until": NOW + 3 * D}]
    state = put({"op": "unsnooze", "key": "approval:ops:s1:r1"})
    assert [s["key"] for s in state["snoozes"]] == ["card:t_3b3fb006"]
    put({"op": "archive", "key": "report:default:a"})
    put({"op": "archive", "key": "report:default:b"})
    state = put({"op": "archive", "key": "report:default:a"})  # idempotent
    assert state["archived"] == ["report:default:a", "report:default:b"]
    state = put({"op": "unarchive", "key": "report:default:a"})
    assert state["archived"] == ["report:default:b"]
    state = put({"op": "set_last_visit", "at": NOW})
    assert state["last_visit_at"] == NOW
    assert client.get() == {"ok": True, "label": None, "state": state}


@pytest.mark.parametrize("body", [
    {"op": "explode", "key": "card:t_1"},
    {"op": [], "key": "card:t_1"},
    {"op": {}, "key": "card:t_1"},
    {"op": "archive", "key": "card:t_1", "extra": True},
    {"op": "snooze", "key": "card:t_1"},
    {"op": "archive", "key": "session:abc"},
    {"op": "archive", "key": "card:has space"},
    {"op": "archive", "key": "card:" + "x" * 201},
    {"op": "archive", "key": 7},
    {"op": "snooze", "key": "card:t_1", "until": NOW + 61 * D},
    {"op": "snooze", "key": "card:t_1", "until": NOW - 2 * D},
    {"op": "snooze", "key": "card:t_1", "until": True},
    {"op": "snooze", "key": "card:t_1", "until": "tomorrow"},
    {"op": "set_last_visit", "at": NOW + 61 * D},
    {"op": "set_last_visit"},
    {"op": "snooze", "key": "card:t_1", "until": 10**400},
    {"op": "set_last_visit", "at": -(10**400)},
])
def test_invalid_operations_are_422_and_write_nothing(client, hermes_root, body):
    status, _response = client.put(body)
    assert status == 422
    assert not _path(hermes_root).exists()


def test_non_object_body_is_422(client):
    assert client.put(["op", "archive"])[0] == 422


def test_prune_expired_and_finished_cards(client, hermes_root):
    path = _path(hermes_root)
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps({"version": 1, "archived": [], "last_visit_at": None, "snoozes": [
        {"key": "job:ops:e5f6a1b2c3d4", "until": NOW - 10},  # expired
        {"key": "card:t_5e6f7a8b", "until": NOW + D},  # done
        {"key": "card:t_gone0000", "until": NOW + D},  # gone
        {"key": "card:t_dead0001", "until": NOW + D},  # archived
        {"key": "card:t_3b3fb006", "until": NOW + D},  # still blocked
    ]}), encoding="utf-8")
    state = client.put({"op": "set_last_visit", "at": NOW})[1]["state"]
    assert state["snoozes"] == [{"key": "card:t_3b3fb006", "until": NOW + D}]


def test_prune_keeps_card_snoozes_when_board_unreadable(client, hermes_root):
    (hermes_root / "kanban.db").unlink()
    client.put({"op": "snooze", "key": "card:t_5e6f7a8b", "until": NOW + D})
    state = client.put({"op": "set_last_visit", "at": NOW})[1]["state"]
    assert state["snoozes"] == [{"key": "card:t_5e6f7a8b", "until": NOW + D}]


def test_snooze_limit(tmp_path):
    path = tmp_path / "state.json"
    full = {"version": 1, "archived": [], "last_visit_at": None,
            "snoozes": [{"key": f"approval:ops:s:{i}", "until": NOW + D} for i in range(store.MAX_SNOOZES)]}
    path.write_text(json.dumps(full), encoding="utf-8")
    with pytest.raises(store.StateError):
        store.apply_op(path, {"op": "snooze", "key": "approval:ops:s:new", "until": NOW + D}, NOW)
    # re-snoozing an existing key is still allowed at the limit
    store.apply_op(path, {"op": "snooze", "key": "approval:ops:s:3", "until": NOW + 2 * D}, NOW)
    # expired entries do not count against the limit
    full["snoozes"][0]["until"] = NOW - 1
    path.write_text(json.dumps(full), encoding="utf-8")
    store.apply_op(path, {"op": "snooze", "key": "approval:ops:s:new", "until": NOW + D}, NOW)


def test_archive_limit_drops_oldest_first(tmp_path):
    path = tmp_path / "state.json"
    keys = [f"report:d:{i:05d}" for i in range(store.MAX_ARCHIVED)]
    path.write_text(json.dumps({"version": 1, "snoozes": [], "archived": keys, "last_visit_at": None}),
                    encoding="utf-8")
    state = store.apply_op(path, {"op": "archive", "key": "report:d:new"}, NOW)["state"]
    assert len(state["archived"]) == store.MAX_ARCHIVED
    assert state["archived"][0] == "report:d:00001" and state["archived"][-1] == "report:d:new"


def test_file_size_limit_drops_oldest_archived(tmp_path):
    path = tmp_path / "state.json"
    keys = [f"report:default:{i:05d}_" + "x" * 180 for i in range(1900)]  # ~380 KB of keys
    path.write_text(json.dumps({"version": 1, "snoozes": [], "archived": keys[:1]}).replace(
        '"archived"', '"last_visit_at": null, "archived"'), encoding="utf-8")
    state = store.apply(store.empty_state(), {"op": "archive", "key": keys[0]})
    state["archived"] = keys
    data = store._serialize(state)
    assert len(data) <= store.MAX_BYTES
    kept = json.loads(data)["archived"]
    assert kept[-1] == keys[-1] and kept[0] != keys[0]  # newest kept, oldest dropped


def test_interrupted_write_leaves_the_old_file(tmp_path, monkeypatch):
    path = tmp_path / "state.json"
    store.apply_op(path, {"op": "archive", "key": "report:d:one"}, NOW)
    before = path.read_bytes()

    def crash(src, dst):
        raise OSError("power cut between temp write and rename")

    monkeypatch.setattr(store, "_replace", crash)
    with pytest.raises(OSError):
        store.apply_op(path, {"op": "archive", "key": "report:d:two"}, NOW)
    assert path.read_bytes() == before
    assert sorted(p.name for p in tmp_path.iterdir()) == ["state.json", "state.json.lock"]  # temp cleaned up
    assert store.read_state(path)["state"]["archived"] == ["report:d:one"]


def test_partial_temp_file_is_never_read(tmp_path):
    path = tmp_path / "state.json"
    store.apply_op(path, {"op": "archive", "key": "report:d:one"}, NOW)
    (tmp_path / ".state.abc.tmp").write_text('{"version": 1, "snoo', encoding="utf-8")  # a crash leftover
    assert store.read_state(path) == {"ok": True, "label": None, "state": {
        "version": 1, "snoozes": [], "archived": ["report:d:one"], "last_visit_at": None}}


def test_concurrent_writers_lose_nothing(tmp_path):
    """Separate lock handles (as separate plugin-host processes would have) serialize; each write re-reads."""
    path = tmp_path / "state.json"
    errors = []

    def worker(i):
        try:
            store.apply_op(path, {"op": "archive", "key": f"report:d:{i:03d}"}, NOW)
        except Exception as exc:  # noqa: BLE001
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(24)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert errors == []
    assert sorted(store.read_state(path)["state"]["archived"]) == [f"report:d:{i:03d}" for i in range(24)]


def test_lock_timeout(tmp_path, monkeypatch):
    path = tmp_path / "state.json"
    monkeypatch.setattr(store, "LOCK_TIMEOUT_S", 0.2)
    with store._locked(path.with_name("state.json.lock")):
        with pytest.raises(store.StateLockTimeout):
            store.apply_op(path, {"op": "archive", "key": "report:d:x"}, NOW)
    assert not path.exists()


def test_state_sample_fixture_is_valid(client, hermes_root):
    """``tests/fixtures/state.sample.json`` (a StateResponse) is consumed by the TypeScript guards."""
    sample = json.loads(STATE_SAMPLE.read_text(encoding="utf-8"))
    assert sample["ok"] is True and sample["label"] is None
    path = _path(hermes_root)
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps(sample["state"]), encoding="utf-8")
    assert client.get() == sample
