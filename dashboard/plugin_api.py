"""Mission Control backend: what the page needs from the machine Hermes runs on.

Mounted at ``/api/plugins/hermes-mission-control/`` once the plugin is in ``plugins.enabled``; it runs in the
plugin host (a separate process), so it reads files and the kanban database only, never gateway state. The
payloads are specified in ``docs/contract.md``. Every path is resolved per request, never at import.

This file is a thin FastAPI shell; the logic lives in sibling modules that import only the standard library and
``croniter``:

    GET  /summary              ``reads.build_summary``  kanban board (read-only connection) + cron per profile
    GET  /state                ``reads.read_state``     the plugin's state file
    PUT  /state                ``state_store.apply_op`` one allow-listed state operation
    POST /cards/{id}/answer    ``actions.answer``       decision comment + unblock  (the only kanban writes)
    POST /cards/{id}/reply     ``actions.reply``        comment only
    POST /cards/{id}/resume    ``actions.resume``       optional comment, then unblock
    POST /cards/{id}/review    ``actions.review``       accept (complete) or request changes (comment + reopen-review)

GET handlers reach only ``reads`` (a static test walks the call graph and fails on any write call).
"""

from __future__ import annotations

import importlib.util
import logging
import sys
import time
from pathlib import Path

from fastapi import APIRouter, Body
from fastapi.responses import JSONResponse

router = APIRouter()
logger = logging.getLogger("hermes_plugins.hermes_mission_control")


def _sibling(name: str):
    """Sibling modules of this file. The plugin host imports this file standalone (no package, plugin dir not
    on ``sys.path``), so a relative import is not available."""
    module_name = f"hermes_mission_control_{name}"
    if module_name not in sys.modules:
        spec = importlib.util.spec_from_file_location(module_name, Path(__file__).with_name(f"{name}.py"))
        module = importlib.util.module_from_spec(spec)
        sys.modules[module_name] = module
        spec.loader.exec_module(module)
    return sys.modules[module_name]


_paths = _sibling("paths")
_reads = _sibling("reads")
_state = _sibling("state_store")
_actions = _sibling("actions")


def _now() -> int:
    return int(time.time())


@router.get("/summary")
def summary() -> dict:
    return _reads.build_summary(_now())


@router.get("/state")
def get_state() -> dict:
    return _reads.read_state()


@router.put("/state")
def put_state(body: dict = Body(...)):
    try:
        return _state.apply_op(_paths.state_path(), body, _now(), _reads.card_statuses)
    except _state.StateError as exc:
        return JSONResponse(status_code=422, content={"error": "invalid", "detail": str(exc)})
    except _state.StateLockTimeout as exc:
        return JSONResponse(status_code=503, content={"error": "busy", "detail": str(exc)})
    except OSError as exc:
        return JSONResponse(status_code=500, content={"error": "write_failed", "detail": type(exc).__name__})


def _card_action(handler, card_id: str, body):
    try:
        return handler(card_id, body)
    except _actions.ActionError as exc:
        # Every refused or failed card write reaches the page as a toast; leave a line for it in the Hermes logs.
        logger.warning("card action %s refused: task_id=%s status=%s error=%s step=%s",
                       getattr(handler, "__name__", "?"), card_id, exc.status, exc.body.get("error"),
                       exc.body.get("step"))
        return JSONResponse(status_code=exc.status, content=exc.body)
    except Exception:
        logger.exception("card action %s crashed: task_id=%s", getattr(handler, "__name__", "?"), card_id)
        raise


@router.post("/cards/{card_id}/answer")
def answer_card(card_id: str, body: dict = Body(...)):
    return _card_action(_actions.answer, card_id, body)


@router.post("/cards/{card_id}/reply")
def reply_card(card_id: str, body: dict = Body(...)):
    return _card_action(_actions.reply, card_id, body)


@router.post("/cards/{card_id}/resume")
def resume_card(card_id: str, body: dict = Body(...)):
    return _card_action(_actions.resume, card_id, body)


@router.post("/cards/{card_id}/review")
def review_card(card_id: str, body: dict = Body(...)):
    return _card_action(_actions.review, card_id, body)
