"""hermes-mission-control: a UI-only unified package.

The Desktop/Webapp half (``desktop/plugin.js``) renders the Mission Control page; the backend half
(``dashboard/plugin_api.py``) is mounted at ``/api/plugins/hermes-mission-control/`` by the plugin host
once the plugin is in ``plugins.enabled``. ``register()`` intentionally registers no tools or hooks.
"""

from __future__ import annotations


def register(ctx) -> None:  # noqa: ARG001 - the plugin contributes no tools or hooks
    return None


__all__ = ["register"]
