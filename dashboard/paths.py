"""Where Mission Control's data lives. Pure path resolution: nothing here creates, opens or writes a file.

Every path comes from the Hermes **root** home (``get_default_hermes_root()``), never the active profile's
home, so the answer is the same whichever profile the plugin host serves. ``hermes_constants`` is a published
Hermes module; it is optional here so the tests run without Hermes installed.

Test override: ``MC_HERMES_ROOT`` (environment) pins the root; ``MC_KANBAN_DB`` pins the kanban file.
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

PLUGIN_NAME = "hermes-mission-control"
_PROFILE_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


def _fallback_root() -> Path:
    """The root rules of ``hermes_constants.get_default_hermes_root`` for a host without Hermes: ``HERMES_HOME``
    unwrapped from ``<root>/profiles/<name>``, else the platform default."""
    env_home = os.environ.get("HERMES_HOME", "").strip()
    if env_home:
        path = Path(os.path.expanduser(os.path.expandvars(env_home)))
        return path.parent.parent if path.parent.name == "profiles" else path
    if sys.platform == "win32":
        local = os.environ.get("LOCALAPPDATA", "").strip()
        return (Path(local) if local else Path.home() / "AppData" / "Local") / "hermes"
    return Path.home() / ".hermes"


def hermes_root() -> Path:
    override = os.environ.get("MC_HERMES_ROOT", "").strip()
    if override:
        return Path(override)
    try:
        from hermes_constants import get_default_hermes_root
    except ImportError:
        return _fallback_root()
    return Path(get_default_hermes_root())


def kanban_db_path() -> Path:
    """The ``default`` board: ``<kanban home>/kanban.db``, the same file ``hermes kanban --board default`` writes
    (kanban home = ``HERMES_KANBAN_HOME`` or the root)."""
    override = os.environ.get("MC_KANBAN_DB", "").strip()
    if override:
        return Path(override)
    kanban_home = os.environ.get("HERMES_KANBAN_HOME", "").strip()
    return (Path(os.path.expanduser(kanban_home)) if kanban_home else hermes_root()) / "kanban.db"


def profile_homes() -> dict[str, Path]:
    """``default`` is the root; every other profile is ``<root>/profiles/<name>/``. Sorted, default first."""
    root = hermes_root()
    homes = {"default": root}
    try:
        entries = sorted((root / "profiles").iterdir(), key=lambda p: p.name)
    except OSError:
        entries = []
    for entry in entries:
        name = entry.name.lower()
        if name != "default" and _PROFILE_NAME_RE.match(name) and entry.is_dir():
            homes[name] = entry
    return homes


def state_path() -> Path:
    return hermes_root() / "plugin-data" / PLUGIN_NAME / "state.json"
