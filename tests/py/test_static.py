"""Static guarantees (tasks 4.4, 5.4; mission-control-data-access "Read paths cannot write" and "Unlisted write"):

(a) only ``actions.py`` and ``state_store.py`` contain write calls (subprocess, os.replace/remove/..., open for
    writing, write_text/write_bytes, unlink, mkdir, mutating SQL);
(b) no GET handler can reach ``actions`` or a ``state_store`` writer, following calls across the sibling modules;
(c) ``actions.py`` runs only the allow-listed ``hermes kanban`` verbs, and only through ``_kanban``;
plus Hermes-import hygiene (no ``hermes_cli``/``cron.jobs``/``hermes_time``; ``hermes_constants`` public names
only) and stdlib + croniter only outside the ``plugin_api.py`` shell. Pure AST: no fastapi needed.
"""

from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

import pytest

from mc_fixtures import DASHBOARD

WRITE_MODULES = {"actions.py", "state_store.py"}
ALLOWED_VERBS = {"comment", "unblock", "complete", "reopen-review"}
OS_WRITES = {"replace", "rename", "remove", "unlink", "rmdir", "removedirs", "makedirs", "mkdir", "truncate",
             "write", "chmod", "link", "symlink", "system", "popen", "spawnl", "spawnv", "execv", "startfile"}
METHOD_WRITES = {"write_text", "write_bytes", "unlink", "mkdir", "touch", "rmdir", "rename", "symlink_to",
                 "hardlink_to", "chmod", "executescript", "commit"}
WRITE_MODULE_IMPORTS = {"subprocess", "shutil", "tempfile", "msvcrt", "fcntl"}
SQL_WRITE = re.compile(r"^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|VACUUM|ATTACH|REINDEX)\b", re.I)
SQL_CALLS = {"execute", "executemany", "executescript"}
SQL_PRAGMA_WRITE = re.compile(r"PRAGMA\s+(?!query_only\b|table_info\b|wal_autocheckpoint\b)\w+\s*=", re.I)
STDLIB = set(sys.stdlib_module_names)


def _modules() -> dict[str, ast.Module]:
    return {p.name: ast.parse(p.read_text(encoding="utf-8"), filename=p.name) for p in sorted(DASHBOARD.glob("*.py"))}


def _dotted(node) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return f"{_dotted(node.value)}.{node.attr}"
    return ""


def write_calls(tree: ast.AST) -> list[str]:
    """Every write-shaped call or import in ``tree``."""
    found = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found += [f"import {a.name}" for a in node.names if a.name.split(".")[0] in WRITE_MODULE_IMPORTS]
        elif isinstance(node, ast.ImportFrom):
            if (node.module or "").split(".")[0] in WRITE_MODULE_IMPORTS:
                found.append(f"from {node.module} import")
            if node.module == "os":
                found += [f"from os import {a.name}" for a in node.names if a.name in OS_WRITES]
        elif isinstance(node, ast.Call):
            name = _dotted(node.func)
            parts = name.split(".")
            if parts[0] in ("subprocess", "shutil", "tempfile") or name.startswith("os.") and parts[-1] in OS_WRITES:
                found.append(name)
            elif isinstance(node.func, ast.Attribute) and node.func.attr in METHOD_WRITES:
                found.append(f".{node.func.attr}()")
            elif name in ("open", "io.open", "os.fdopen") or name.endswith(".open") and name != "os.open":
                mode = node.args[1] if len(node.args) > 1 else next(
                    (k.value for k in node.keywords if k.arg == "mode"), None)
                if mode is not None and not (isinstance(mode, ast.Constant) and isinstance(mode.value, str)
                                             and not set(mode.value) & set("wax+")):
                    found.append(f"{name}(mode={ast.unparse(mode)})")
            elif name == "os.open":
                flags = ast.unparse(node.args[1]) if len(node.args) > 1 else ""
                if re.search(r"O_(WRONLY|RDWR|CREAT|TRUNC|APPEND)", flags):
                    found.append(f"os.open({flags})")
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr in SQL_CALLS:
            for arg in node.args[:1]:
                if isinstance(arg, ast.Name):  # SQL text the checker cannot see
                    found.append(f"SQL from variable {arg.id}")
                for const in ast.walk(arg):
                    if isinstance(const, ast.Constant) and isinstance(const.value, str) and (
                            SQL_WRITE.search(const.value) or SQL_PRAGMA_WRITE.search(const.value)):
                        found.append(f"SQL {const.value.strip()[:40]!r}")
    return found


# --- (a) ---------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("name", sorted(p.name for p in DASHBOARD.glob("*.py")))
def test_only_write_modules_contain_write_calls(name):
    tree = _modules()[name]
    found = write_calls(tree)
    if name in WRITE_MODULES:
        return
    assert found == [], f"{name} contains write calls: {found}"


def test_actions_never_writes_sql_or_files():
    found = [f for f in write_calls(_modules()["actions.py"]) if not f.startswith(("import subprocess", "subprocess."))]
    assert found == [], found


def test_checker_catches_unlisted_mutations():
    """The checker itself: each of these must be flagged."""
    samples = [
        "import subprocess\nsubprocess.run(['x'])",
        "import os\nos.replace('a', 'b')",
        "import os\nos.remove('a')",
        "open('f', 'w')",
        "open('f', mode='a')",
        "open(p, m)",
        "from pathlib import Path\nPath('x').write_text('y')",
        "p.unlink()",
        "conn.execute('INSERT INTO tasks VALUES (1)')",
        "conn.execute(f'UPDATE tasks SET status = {s}')",
        "conn.execute('PRAGMA journal_mode=DELETE')",
        "import shutil\nshutil.rmtree('x')",
        "from os import replace",
        "conn.commit()",
    ]
    for sample in samples:
        assert write_calls(ast.parse(sample)), sample
    for harmless in ["open('f', encoding='utf-8')", "open('f', 'rb')", "conn.execute('PRAGMA query_only=1')",
                     "conn.execute('PRAGMA wal_autocheckpoint=0')",
                     "conn.execute('SELECT 1')", "'x'.replace('a', 'b')"]:
        assert write_calls(ast.parse(harmless)) == [], harmless


# --- (b) ---------------------------------------------------------------------------------------------------

def _aliases(tree: ast.Module) -> dict[str, str]:
    """``_x = _sibling("name")`` -> {"_x": "name.py"}."""
    out = {}
    for node in tree.body:
        if (isinstance(node, ast.Assign) and isinstance(node.value, ast.Call)
                and _dotted(node.value.func) == "_sibling" and node.value.args
                and isinstance(node.value.args[0], ast.Constant)):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    out[target.id] = f"{node.value.args[0].value}.py"
    return out


def _functions(tree: ast.Module) -> dict[str, ast.AST]:
    return {n.name: n for n in tree.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))}


def reachable(modules: dict[str, ast.Module], start: tuple[str, str]) -> set[tuple[str, str]]:
    """(module, function) pairs reachable from ``start`` through names and sibling-module attributes."""
    seen: set[tuple[str, str]] = set()
    stack = [start]
    while stack:
        module, func = stack.pop()
        if (module, func) in seen:
            continue
        seen.add((module, func))
        tree = modules[module]
        aliases, funcs = _aliases(tree), _functions(tree)
        node = funcs.get(func)
        if node is None:
            continue
        attribute_bases = {id(s.value) for s in ast.walk(node) if isinstance(s, ast.Attribute)}
        for sub in ast.walk(node):
            if isinstance(sub, ast.Name) and sub.id in funcs:
                stack.append((module, sub.id))
            elif isinstance(sub, ast.Attribute) and isinstance(sub.value, ast.Name) and sub.value.id in aliases:
                stack.append((aliases[sub.value.id], sub.attr))
            elif isinstance(sub, ast.Name) and sub.id in aliases and id(sub) not in attribute_bases:
                stack.append((aliases[sub.id], "*"))  # the module object itself escapes: treat as all of it
    return seen


def _get_handlers(tree: ast.Module) -> list[str]:
    out = []
    for node in tree.body:
        if isinstance(node, ast.FunctionDef):
            for deco in node.decorator_list:
                if isinstance(deco, ast.Call) and _dotted(deco.func) == "router.get":
                    out.append(node.name)
    return out


def test_get_handlers_cannot_reach_a_write():
    modules = _modules()
    handlers = _get_handlers(modules["plugin_api.py"])
    assert sorted(handlers) == ["get_state", "summary"]
    for handler in handlers:
        reached = reachable(modules, ("plugin_api.py", handler))
        assert not any(m == "actions.py" for m, _ in reached), (handler, sorted(reached))
        assert not any(f == "*" for _, f in reached), (handler, "a sibling module escapes whole")
        for module, func in reached:
            node = _functions(modules[module]).get(func)
            if node is not None:
                assert write_calls(node) == [], (handler, module, func, write_calls(node))


def test_reachability_detects_a_path_to_actions():
    """The call-graph walk itself: a GET handler that calls a helper that calls actions is caught."""
    bad = ast.parse(
        "_actions = _sibling('actions')\n"
        "def helper():\n    return _actions.answer('t', {})\n"
        "@router.get('/x')\ndef x():\n    return helper()\n")
    modules = {**_modules(), "plugin_api.py": bad}
    assert ("actions.py", "answer") in reachable(modules, ("plugin_api.py", "x"))


def test_state_writer_only_from_put():
    tree = _modules()["plugin_api.py"]
    callers = {n.name for n in tree.body if isinstance(n, ast.FunctionDef)
               and any(_dotted(s) == "_state.apply_op" for s in ast.walk(n))}
    assert callers == {"put_state"}


# --- (c) ---------------------------------------------------------------------------------------------------

def test_actions_runs_only_allow_listed_verbs():
    tree = _modules()["actions.py"]
    allowed = next(n.value for n in tree.body if isinstance(n, ast.Assign)
                   and any(isinstance(t, ast.Name) and t.id == "ALLOWED_VERBS" for t in n.targets))
    assert {e.value for e in allowed.args[0].elts} == ALLOWED_VERBS
    verbs = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and _dotted(node.func) in ("_kanban", "_step"):
            index = 0 if _dotted(node.func) == "_kanban" else 1
            arg = node.args[index]
            if isinstance(arg, ast.Name) and arg.id == "verb":
                continue  # the pass-through inside _step
            assert isinstance(arg, ast.Constant), ast.unparse(node)
            verbs.append(arg.value)
    assert set(verbs) <= ALLOWED_VERBS and verbs
    comment_def = _functions(tree)["_comment"]
    assert "_step('comment', 'comment'" in ast.unparse(comment_def)
    # subprocess is used only inside _kanban
    for name, node in _functions(tree).items():
        uses = [s for s in ast.walk(node) if _dotted(s).startswith("subprocess.run")]
        assert not uses or name == "_kanban", name


def _post_handlers(tree: ast.Module) -> dict[str, str]:
    """``{handler name: route path}`` for every ``@router.post`` handler."""
    out = {}
    for node in tree.body:
        if isinstance(node, ast.FunctionDef):
            for deco in node.decorator_list:
                if isinstance(deco, ast.Call) and _dotted(deco.func) == "router.post":
                    out[node.name] = deco.args[0].value
    return out


def _verbs_reached(modules, start) -> set[str]:
    """The ``hermes kanban`` verbs a handler can run: constant verbs of ``_step``/``_kanban`` calls in every reached
    ``actions.py`` function."""
    verbs = set()
    for module, func in reachable(modules, start):
        node = _functions(modules[module]).get(func)
        if module != "actions.py" or node is None:
            continue
        for sub in ast.walk(node):
            if isinstance(sub, ast.Call) and _dotted(sub.func) in ("_kanban", "_step"):
                arg = sub.args[0 if _dotted(sub.func) == "_kanban" else 1]
                if isinstance(arg, ast.Constant):
                    verbs.add(arg.value)
    return verbs


def test_resume_is_a_post_that_reaches_only_comment_and_unblock():
    """revise-mission-control-ui D2: resume adds no verb; it runs comment (optional) then unblock."""
    modules = _modules()
    posts = _post_handlers(modules["plugin_api.py"])
    assert posts == {"answer_card": "/cards/{card_id}/answer", "reply_card": "/cards/{card_id}/reply",
                     "resume_card": "/cards/{card_id}/resume", "review_card": "/cards/{card_id}/review"}
    reached = reachable(modules, ("plugin_api.py", "resume_card"))
    assert ("actions.py", "resume") in reached
    assert not ({("actions.py", f) for f in ("answer", "reply", "review")} & reached)
    assert _verbs_reached(modules, ("plugin_api.py", "resume_card")) == {"comment", "unblock"}
    assert _verbs_reached(modules, ("plugin_api.py", "reply_card")) == {"comment"}
    for handler in _get_handlers(modules["plugin_api.py"]):
        assert ("actions.py", "resume") not in reachable(modules, ("plugin_api.py", handler))


# --- imports -------------------------------------------------------------------------------------------------

FORBIDDEN_HERMES = ("hermes_cli", "cron", "hermes_time", "agent", "gateway", "tools", "plugins", "persistence")


@pytest.mark.parametrize("name", sorted(p.name for p in DASHBOARD.glob("*.py")))
def test_imports(name):
    tree = _modules()[name]
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules = [a.name for a in node.names]
            names = []
        elif isinstance(node, ast.ImportFrom):
            modules = [node.module or ""]
            names = [a.name for a in node.names]
        else:
            continue
        for module in modules:
            top = module.split(".")[0]
            assert top not in FORBIDDEN_HERMES, f"{name}: {module}"
            if top == "hermes_constants":
                assert all(not n.startswith("_") for n in names), f"{name}: private hermes_constants name"
            allowed = STDLIB | {"croniter", "hermes_constants", "__future__"}
            if name == "plugin_api.py":
                allowed = allowed | {"fastapi"}
            assert top in allowed, f"{name} imports {module} (stdlib + croniter only outside the shell)"
        if isinstance(node, ast.Call) and _dotted(node.func) in ("importlib.import_module", "__import__"):
            pytest.fail(f"{name}: dynamic import")
