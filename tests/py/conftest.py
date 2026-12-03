"""Pytest fixtures; the helpers live in ``mc_fixtures.py`` (this directory is put on ``sys.path`` because
pytest runs with ``--import-mode=importlib``)."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from mc_fixtures import NOW, build_root, load_api  # noqa: E402


@pytest.fixture
def hermes_root(tmp_path, monkeypatch):
    root = build_root(tmp_path / "hermes")
    monkeypatch.setenv("MC_HERMES_ROOT", str(root))
    monkeypatch.delenv("MC_KANBAN_DB", raising=False)
    monkeypatch.delenv("HERMES_KANBAN_HOME", raising=False)
    monkeypatch.delenv("MC_HERMES_CLI", raising=False)
    return root


@pytest.fixture
def api(hermes_root, monkeypatch):
    pytest.importorskip("fastapi")
    pytest.importorskip("httpx")
    module = load_api()
    monkeypatch.setattr(module, "_now", lambda: NOW)
    return module


@pytest.fixture
def client(api):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    app = FastAPI()
    app.include_router(api.router)  # the host mounts it at /api/plugins/hermes-mission-control/
    with TestClient(app) as test_client:
        yield test_client


FAKE_CLI = r'''
import json, os, sys
argv = sys.argv[1:]
with open(os.environ["MC_FAKE_LOG"], "a", encoding="utf-8") as log:
    log.write(json.dumps({"argv": argv, "worker_env": "HERMES_KANBAN_TASK" in os.environ}) + "\n")
verb = argv[3] if len(argv) > 3 else ""
sys.exit(1 if verb in os.environ.get("MC_FAKE_FAIL", "").split(",") else 0)
'''


class FakeCli:
    def __init__(self, log: Path):
        self.log = log

    def calls(self) -> list[dict]:
        if not self.log.exists():
            return []
        import json
        return [json.loads(line) for line in self.log.read_text(encoding="utf-8").splitlines()]

    def argvs(self) -> list[list[str]]:
        return [call["argv"] for call in self.calls()]


@pytest.fixture
def fake_cli(hermes_root, tmp_path, monkeypatch):
    """Point ``actions`` at a fake ``hermes`` that records its argv (never the real CLI)."""
    from mc_fixtures import load

    script = tmp_path / "fake_hermes.py"
    script.write_text(FAKE_CLI, encoding="utf-8")
    log = tmp_path / "fake_cli.log"
    monkeypatch.setenv("MC_FAKE_LOG", str(log))
    monkeypatch.delenv("MC_FAKE_FAIL", raising=False)
    monkeypatch.setattr(load("actions"), "CLI_PREFIX", [sys.executable, str(script)])
    return FakeCli(log)
