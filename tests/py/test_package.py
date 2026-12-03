"""Package-level checks: the unified-package layout the Hermes loader and catalog expect."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_layout_files_exist():
    for rel in ("plugin.yaml", "__init__.py", "dashboard/manifest.json", "dashboard/dist/index.js",
                "desktop/plugin.js", "sdk.d.ts", "package.json", "package-lock.json", "LICENSE", "README.md"):
        assert (ROOT / rel).is_file(), rel


def test_manifest_requires_semver_floor_and_registers_nothing():
    text = (ROOT / "plugin.yaml").read_text(encoding="utf-8")
    assert re.search(r'^requires_hermes: ">=0\.22\.0"$', text, re.M)
    assert re.search(r"^provides_tools: \[\]$", text, re.M)
    assert re.search(r"^provides_hooks: \[\]$", text, re.M)
    manifest = json.loads((ROOT / "dashboard/manifest.json").read_text(encoding="utf-8"))
    assert manifest["tab"] == {"path": "/hermes-mission-control", "hidden": True}
    assert manifest["entry"] == "dist/index.js"


def test_register_is_a_no_op():
    namespace: dict = {}
    exec(compile((ROOT / "__init__.py").read_text(encoding="utf-8"), "__init__.py", "exec"), namespace)
    calls = []

    class Ctx:
        def __getattr__(self, name):
            calls.append(name)
            raise AssertionError(f"register() touched ctx.{name}")

    assert namespace["register"](Ctx()) is None
    assert calls == []
