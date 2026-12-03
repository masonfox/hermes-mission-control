"""The read paths behind ``GET /summary`` and ``GET /state`` (stdlib + croniter only; ``plugin_api`` is a thin
FastAPI shell over this). Nothing reachable from here writes: the static test in ``tests/py/test_static.py``
walks the call graph from the GET handlers through this module and fails on any write call."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

CONTRACT_VERSION = 1


def _sibling(name: str):
    module_name = f"hermes_mission_control_{name}"
    if module_name not in sys.modules:
        spec = importlib.util.spec_from_file_location(module_name, Path(__file__).with_name(f"{name}.py"))
        module = importlib.util.module_from_spec(spec)
        sys.modules[module_name] = module
        spec.loader.exec_module(module)
    return sys.modules[module_name]


_paths = _sibling("paths")
_kanban = _sibling("kanban_read")
_cron = _sibling("cron_read")
_state = _sibling("state_store")


def build_summary(now: int) -> dict:
    """``GET /summary`` (docs/contract.md). One failing source never fails the payload."""
    kanban = _kanban.summary(_paths.kanban_db_path(), now)
    try:
        homes = _paths.profile_homes()
    except Exception:  # noqa: BLE001 - a broken root never fails the payload
        homes = {}
    return {
        "version": CONTRACT_VERSION,
        "generated_at": now,
        "kanban": kanban,
        "cron": _cron.read_all(homes, now),
        "profiles": list(homes),
    }


def read_state() -> dict:
    """``GET /state``."""
    return _state.read_state(_paths.state_path())


def card_statuses(ids):
    """For pruning snoozes on finished cards (used by the state write); ``None`` when the board is unreadable."""
    try:
        conn, _mode = _kanban.open_readonly(_paths.kanban_db_path())
    except _kanban.KanbanUnavailable:
        return None
    try:
        return _kanban.card_statuses(conn, ids)
    finally:
        conn.close()
