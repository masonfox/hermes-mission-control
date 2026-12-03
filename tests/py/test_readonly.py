"""Read-only proof (task 4.4, build check 7.3, carry-in a: ``docs/research/kanban-readonly-probe.md``).

The read paths (``reads.build_summary`` / ``reads.read_state``, which ``GET /summary`` and ``GET /state`` return
as is) run against a 0444 database and 0444 job files, against a database with a live writer (WAL files
present) and an idle one (no WAL files), through the ``query_only`` fallback, and through ``immutable=1``.
In every case the main database file's hash and mtime are unchanged and the only files that may appear are
SQLite's own ``-wal``/``-shm`` side files, with an empty ``-wal`` (a reader never writes a frame). Observed on
Windows (SQLite 3.53): ``mode=ro`` opens the idle 0444 database and still creates both side files when the
directory is writable; ``immutable=1`` creates none.
"""

from __future__ import annotations

import hashlib
import os
import sqlite3
import stat
import sys

import pytest
from pathlib import Path

from mc_fixtures import NOW, load

reads = load("reads")
kr = load("kanban_read")
SIDE_FILES = {"kanban.db-wal", "kanban.db-shm"}
# open mode -> new files a reader may leave behind (WAL absent at the start)
ALLOWED_NEW = {"ro": SIDE_FILES, "query_only": SIDE_FILES, "immutable": set(), None: set()}
# The writable ``query_only`` fallback needs checkpoint-on-close control (absent on Python 3.11); tests that need
# a real ``query_only`` connection are skipped without it, and the fail-closed path is covered by simulation below.
HAS_CKPT_CONTROL = hasattr(sqlite3, "SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE") and hasattr(sqlite3.Connection, "setconfig")
needs_ckpt_control = pytest.mark.skipif(not HAS_CKPT_CONTROL,
                                        reason="sqlite3 cannot disable checkpoint-on-close (Python 3.11): "
                                               "the query_only fallback is never opened")


def _idle_board_gap(kanban) -> bool:
    """True when the host refused ``mode=ro`` on an idle WAL board in a writable directory and this sqlite3
    binding cannot disable checkpoint-on-close (macOS with Python 3.11): the documented labeled gap, with nothing
    fabricated. Any other failure is a test failure."""
    if kanban["ok"] or HAS_CKPT_CONTROL:
        return False
    assert kanban["open_mode"] is None and "writable directory" in kanban["error"], kanban
    assert kanban["cards"] == [] and not any(kanban["totals"].values()), "a gap must not fabricate counts"
    return True


def _assert_new_files(root, before, after, mode):
    new = set(after) - set(before)
    print(f"  new files ({mode}): {sorted(new)}")
    assert new <= ALLOWED_NEW[mode], f"unexpected new files for {mode}: {new}"
    if "kanban.db-wal" in new:
        assert os.path.getsize(root / "kanban.db-wal") == 0, "a reader wrote WAL frames"


def _snapshot(root):
    """Every path in the tree: files as (sha256, mtime), directories (keyed with a trailing ``/``) as present."""
    out = {}
    for dirpath, dirs, files in os.walk(root):
        for name in dirs:
            out[os.path.relpath(os.path.join(dirpath, name), root).replace(os.sep, "/") + "/"] = ("dir",)
        for name in files:
            path = os.path.join(dirpath, name)
            with open(path, "rb") as handle:
                digest = hashlib.sha256(handle.read()).hexdigest()
            out[os.path.relpath(path, root).replace(os.sep, "/")] = (digest, os.stat(path).st_mtime_ns)
    return out


def _sha(path):
    with open(path, "rb") as handle:
        return hashlib.sha256(handle.read()).hexdigest()


def _no_side_files(root):
    for name in SIDE_FILES:
        if (root / name).exists():
            os.remove(root / name)


def _read_only(paths):
    for path in paths:
        os.chmod(path, stat.S_IREAD | stat.S_IRGRP | stat.S_IROTH)  # 0444 (read-only attribute on Windows)


def _writable(paths):
    for path in paths:
        if os.path.exists(path):
            os.chmod(path, stat.S_IREAD | stat.S_IWRITE)


@pytest.fixture
def frozen(hermes_root):
    """0444 database, job files and state file (the 7.3 setup); restored for tmp cleanup."""
    _no_side_files(hermes_root)
    state = hermes_root / "plugin-data" / "hermes-mission-control" / "state.json"
    state.parent.mkdir(parents=True)
    state.write_text('{"version": 1, "snoozes": [], "archived": ["report:default:x"], "last_visit_at": null}',
                     encoding="utf-8")
    files = [hermes_root / "kanban.db", state, *hermes_root.rglob("jobs.json")]
    _read_only(files)
    yield hermes_root
    _writable(files)


def test_read_paths_change_nothing_on_a_0444_board_and_job_files(frozen):
    before = _snapshot(frozen)
    summary = reads.build_summary(NOW)
    state = reads.read_state()
    after = _snapshot(frozen)
    mode = summary["kanban"]["open_mode"]
    print(f"open_mode on 0444 idle board ({sys.platform}): {mode}")
    if not _idle_board_gap(summary["kanban"]):
        assert summary["kanban"]["ok"] is True and summary["kanban"]["totals"]["blocked_person"] == 4
    assert [p["state"] for p in summary["cron"]] == ["ok", "no_jobs", "ok", "ok"]
    assert state["ok"] is True and state["state"]["archived"] == ["report:default:x"]
    for name, fingerprint in before.items():
        assert after[name] == fingerprint, f"{name} changed"
    _assert_new_files(frozen, before, after, mode)


def test_wal_present_with_a_live_writer(hermes_root):
    """WAL files present: a writer holds the database open with an uncheckpointed commit in ``-wal``."""
    db = hermes_root / "kanban.db"
    writer = sqlite3.connect(db)
    try:
        writer.execute("PRAGMA wal_autocheckpoint=0")
        writer.execute("INSERT INTO tasks (id, title, assignee, status, created_at, started_at) "
                       "VALUES ('t_feed0001', 'Live writer card', 'dev', 'running', ?, ?)", (NOW - 60, NOW - 60))
        writer.commit()
        assert (hermes_root / "kanban.db-wal").exists() and (hermes_root / "kanban.db-shm").exists()
        before = _snapshot(hermes_root)
        summary = reads.build_summary(NOW)
        assert reads.read_state()["ok"] is True
        after = _snapshot(hermes_root)
        kanban = summary["kanban"]
        print(f"open_mode with WAL present ({sys.platform}): {kanban['open_mode']}")
        assert kanban["ok"] is True and kanban["open_mode"] in ("ro", "query_only")
        assert kanban["totals"]["running"] == 2  # the committed row still in -wal is seen
        assert kanban["bots"]["dev"]["active"][0]["id"] == "t_feed0001"
        # The whole tree: no new paths, and every file but SQLite's -shm bookkeeping (main db, -wal hash and
        # mtime, job files) is byte- and mtime-identical.
        assert set(after) == set(before), f"paths appeared/vanished: {set(after) ^ set(before)}"
        for name, fingerprint in before.items():
            if name != "kanban.db-shm":
                assert after[name] == fingerprint, f"{name} changed"
    finally:
        writer.close()


def test_wal_absent_idle_board(hermes_root):
    """WAL files absent: the idle state after a checkpoint and last close (where macOS refuses ``mode=ro``)."""
    db = hermes_root / "kanban.db"
    _no_side_files(hermes_root)
    with open(db, "rb") as handle:
        header = handle.read(20)
    assert header[18:20] == b"\x02\x02"  # file format bytes 2/2: still a WAL database
    before = _snapshot(hermes_root)
    summary = reads.build_summary(NOW)
    mode = summary["kanban"]["open_mode"]
    print(f"open_mode with WAL absent ({sys.platform}): {mode}")
    if not _idle_board_gap(summary["kanban"]):
        assert summary["kanban"]["ok"] is True and summary["kanban"]["totals"]["done"] == 2
    after = _snapshot(hermes_root)
    assert after["kanban.db"] == before["kanban.db"]
    _assert_new_files(hermes_root, before, after, mode)


def _macos_refusal(uri):
    raise sqlite3.OperationalError("unable to open database file")


@needs_ckpt_control
def test_query_only_fallback_refuses_writes(hermes_root, monkeypatch):
    """Simulate macOS: ``mode=ro`` refuses an idle WAL database; the fallback is a ``query_only`` connection."""
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    db = hermes_root / "kanban.db"
    _no_side_files(hermes_root)
    main_before = (_sha(db), os.stat(db).st_mtime_ns)
    summary = reads.build_summary(NOW)
    assert summary["kanban"]["ok"] is True and summary["kanban"]["open_mode"] == "query_only"
    assert summary["kanban"]["totals"]["blocked_person"] == 4
    conn, mode = kr.open_readonly(db)
    try:
        assert mode == "query_only"
        for statement in ("INSERT INTO tasks (id, title, status, created_at) VALUES ('t_x', 'x', 'todo', 1)",
                          "UPDATE tasks SET status = 'done'", "DELETE FROM task_events",
                          "CREATE TABLE evil (a)", "DROP TABLE tasks"):
            with pytest.raises(sqlite3.OperationalError, match="readonly"):
                conn.execute(statement)
    finally:
        conn.close()
    assert (_sha(db), os.stat(db).st_mtime_ns) == main_before
    assert set(os.listdir(hermes_root)) - {"kanban.db", "cron", "profiles"} <= SIDE_FILES


@needs_ckpt_control
def test_query_only_fallback_never_checkpoints_committed_wal_frames(hermes_root, monkeypatch, tmp_path):
    """A ``-wal`` with committed frames and no open connection: the fallback, as the last connection to close,
    would checkpoint them into the main file, so it is refused (a labeled gap) and nothing changes."""
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    db = hermes_root / "kanban.db"
    wal = hermes_root / "kanban.db-wal"
    _no_side_files(hermes_root)
    # Orphaned WAL without ``setconfig`` (absent on Python 3.11): copy the database and its committed WAL while
    # the writer is still open, let the writer close (checkpointing its own copy), then put the copies back.
    staged = tmp_path / "staged"
    staged.mkdir()
    writer = sqlite3.connect(db)
    try:
        writer.execute("PRAGMA wal_autocheckpoint=0")
        writer.execute("INSERT INTO tasks (id, title, assignee, status, created_at) "
                       "VALUES ('t_walonly1', 'WAL only', 'dev', 'todo', 1)")
        writer.commit()
        for source in (db, wal):
            (staged / source.name).write_bytes(source.read_bytes())
    finally:
        writer.close()
    _no_side_files(hermes_root)
    for source in (db, wal):
        source.write_bytes((staged / source.name).read_bytes())
    assert wal.exists() and wal.stat().st_size > 0
    before = (_sha(db), os.stat(db).st_mtime_ns, _sha(wal))
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is False and kanban["open_mode"] is None and "WAL" in kanban["error"]
    assert (_sha(db), os.stat(db).st_mtime_ns, _sha(wal)) == before


def test_query_only_fallback_never_creates_a_missing_database(tmp_path):
    missing = tmp_path / "kanban.db"
    with pytest.raises(sqlite3.OperationalError):
        kr._open_query_only(missing)
    assert not missing.exists()


def test_other_ro_errors_are_a_gap_not_a_fallback(hermes_root, monkeypatch):
    def broken(uri):
        raise sqlite3.OperationalError("database disk image is malformed")

    def must_not_run(path):
        raise AssertionError("fallback used for a non-open error")

    monkeypatch.setattr(kr, "_open_ro", broken)
    monkeypatch.setattr(kr, "_open_query_only", must_not_run)
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is False and "malformed" in kanban["error"]


def test_immutable_only_when_no_wal_file(hermes_root, monkeypatch):
    """Both earlier attempts fail (read-only directory): ``immutable=1`` when no ``-wal`` exists, else a gap."""
    def refuse(path):
        raise sqlite3.OperationalError("attempt to write a readonly database")

    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    monkeypatch.setattr(kr, "_open_query_only", refuse)
    _no_side_files(hermes_root)
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is True and kanban["open_mode"] == "immutable" and kanban["totals"]["review"] == 1
    (hermes_root / "kanban.db-wal").write_bytes(b"")
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is False and kanban["open_mode"] is None and "WAL" in kanban["error"]
    assert kanban["cards"] == [] and kanban["totals"]["blocked_person"] == 0  # never fabricated


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX directory permissions")
@pytest.mark.skipif(hasattr(os, "geteuid") and os.geteuid() == 0, reason="root ignores permissions")
def test_read_only_directory_real_permissions(hermes_root, monkeypatch):
    """0444 file in a 0555 directory with no WAL files (the third macOS row), ``mode=ro`` refused as on macOS."""
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    _no_side_files(hermes_root)
    db = hermes_root / "kanban.db"
    before = _snapshot(hermes_root)
    os.chmod(db, 0o444)
    os.chmod(hermes_root, 0o555)
    try:
        kanban = reads.build_summary(NOW)["kanban"]
    finally:
        os.chmod(hermes_root, 0o755)
        os.chmod(db, 0o644)
    print(f"open_mode in a read-only directory ({sys.platform}): {kanban['open_mode']}")
    assert kanban["ok"] is True and kanban["open_mode"] in ("query_only", "immutable")
    assert kanban["totals"]["blocked_person"] == 4
    after = _snapshot(hermes_root)
    assert after["kanban.db"][0] == before["kanban.db"][0]
    assert set(after) == set(before)  # nothing could be created in a 0555 directory


def _wal_stat_raising(monkeypatch, error):
    """The ``-wal`` sidecar exists at the existence check but its stat fails (e.g. the last writer closed and
    removed it in between)."""
    real_stat, real_exists = kr.Path.stat, kr.Path.exists

    def stat(self, *args, **kwargs):
        if str(self).endswith("-wal"):
            raise error
        return real_stat(self, *args, **kwargs)

    def exists(self, *args, **kwargs):
        return True if str(self).endswith("-wal") else real_exists(self, *args, **kwargs)

    monkeypatch.setattr(kr.Path, "stat", stat)
    monkeypatch.setattr(kr.Path, "exists", exists)


@needs_ckpt_control
def test_wal_removed_during_the_fallback_preflight_is_treated_as_absent(hermes_root, monkeypatch):
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    _no_side_files(hermes_root)
    _wal_stat_raising(monkeypatch, FileNotFoundError("gone"))
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is True and kanban["open_mode"] == "query_only"


@needs_ckpt_control
def test_wal_stat_failure_during_the_fallback_preflight_is_a_labeled_gap(hermes_root, monkeypatch):
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    _no_side_files(hermes_root)
    _wal_stat_raising(monkeypatch, PermissionError("denied"))
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is False and kanban["open_mode"] is None and "unreadable" in kanban["error"]


def test_no_writable_fallback_without_checkpoint_on_close_control(hermes_root, monkeypatch):
    """Python 3.11's sqlite3 cannot disable checkpoint-on-close, so the writable ``query_only`` fallback is never
    opened there (fail closed). In a writable directory ``immutable=1`` is never used either (a writer could
    commit into a new ``-wal`` it ignores): a labeled gap. In a read-only directory, ``immutable=1`` when no
    ``-wal`` exists, else the gap."""
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    monkeypatch.delattr(sqlite3, "SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE", raising=False)  # as on Python 3.11
    real_connect = sqlite3.connect

    def connect(database, *args, **kwargs):
        assert "mode=rw" not in str(database), "writable fallback opened"
        assert "immutable=1" not in str(database) or not kr._dir_writable(hermes_root), "immutable in writable dir"
        return real_connect(database, *args, **kwargs)

    monkeypatch.setattr(kr.sqlite3, "connect", connect)
    _no_side_files(hermes_root)
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is False and kanban["open_mode"] is None and "writable directory" in kanban["error"]
    assert kanban["cards"] == [] and kanban["totals"]["blocked_person"] == 0  # never fabricated
    monkeypatch.setattr(kr, "_dir_writable", lambda directory: False)  # read-only directory
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is True and kanban["open_mode"] == "immutable"
    (hermes_root / "kanban.db-wal").write_bytes(b"")
    kanban = reads.build_summary(NOW)["kanban"]
    assert kanban["ok"] is False and kanban["open_mode"] is None and "WAL" in kanban["error"]


@pytest.mark.parametrize("target_wal", [False, True])
def test_symlinked_board_uses_the_real_directory_and_wal(hermes_root, monkeypatch, tmp_path, target_wal):
    """A kanban.db symlink in a read-only directory pointing at a board in a writable directory: the writability
    check and the WAL probe follow the link to the real file, so without checkpoint control the result is a
    labeled gap, never ``immutable=1`` on the live target."""
    _no_side_files(hermes_root)
    target = (hermes_root / "kanban.db").resolve()
    link_dir = tmp_path / "ro-link-dir"
    link_dir.mkdir()
    link = link_dir / "kanban.db"
    try:
        os.symlink(target, link)
    except (OSError, NotImplementedError) as exc:
        pytest.skip(f"cannot create a file symlink here: {exc}")
    if target_wal:
        (hermes_root / "kanban.db-wal").write_bytes(b"")
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    monkeypatch.delattr(sqlite3, "SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE", raising=False)
    writable = target.parent
    monkeypatch.setattr(kr, "_dir_writable", lambda directory: Path(directory) == writable)
    real_connect = sqlite3.connect

    def connect(database, *args, **kwargs):
        assert "immutable=1" not in str(database), "immutable opened on a board in a writable directory"
        return real_connect(database, *args, **kwargs)

    monkeypatch.setattr(kr.sqlite3, "connect", connect)
    with pytest.raises(kr.KanbanUnavailable, match="writable directory"):
        kr.open_readonly(link)


def test_open_readonly_checks_the_resolved_path(hermes_root, monkeypatch, tmp_path):
    """Portable form of the symlink case (Windows needs a privilege to create one): ``Path.resolve`` maps a
    stand-in path in a read-only directory to the real board; the directory check and WAL probe must use the
    resolved board, so the result is the writable-directory gap, never ``immutable=1``."""
    _no_side_files(hermes_root)
    target = (hermes_root / "kanban.db").resolve()
    link_dir = tmp_path / "ro-link-dir"
    link_dir.mkdir()
    link = link_dir / "kanban.db"
    link.write_bytes(target.read_bytes())
    real_resolve = Path.resolve

    def resolve(self, strict=False):
        return target if Path(str(self)) == link else real_resolve(self, strict=strict)

    monkeypatch.setattr(kr.Path, "resolve", resolve)
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    monkeypatch.delattr(sqlite3, "SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE", raising=False)
    monkeypatch.setattr(kr, "_dir_writable", lambda directory: Path(directory) != link_dir)
    opened = []
    real_connect = sqlite3.connect
    monkeypatch.setattr(kr.sqlite3, "connect", lambda database, *a, **k: opened.append(database) or
                        real_connect(database, *a, **k))
    with pytest.raises(kr.KanbanUnavailable, match="writable directory"):
        kr.open_readonly(link)
    assert not any("immutable=1" in str(d) for d in opened)


@pytest.mark.parametrize("wal", [None, "empty", "frames"])
@pytest.mark.parametrize("writable_dir", [True, False])
def test_fail_closed_without_checkpoint_on_close_control(hermes_root, monkeypatch, wal, writable_dir):
    """Runs on every Python: with checkpoint control removed (as on 3.11), a writable directory is always a gap
    and nothing changes; a read-only directory uses ``immutable=1`` only when no ``-wal`` exists."""
    monkeypatch.setattr(kr, "_open_ro", _macos_refusal)
    monkeypatch.delattr(sqlite3, "SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE", raising=False)
    monkeypatch.setattr(kr, "_dir_writable", lambda directory: writable_dir)
    db = hermes_root / "kanban.db"
    wal_path = hermes_root / "kanban.db-wal"
    _no_side_files(hermes_root)
    if wal is not None:
        wal_path.write_bytes(b"" if wal == "empty" else b"WAL frame bytes" * 4)
    before = _snapshot(hermes_root)
    kanban = reads.build_summary(NOW)["kanban"]
    if not writable_dir and wal is None:
        assert kanban["ok"] is True and kanban["open_mode"] == "immutable"
    else:
        assert kanban["ok"] is False and kanban["open_mode"] is None and kanban["cards"] == []
        assert ("writable directory" if writable_dir else "WAL") in kanban["error"]
    after = _snapshot(hermes_root)
    assert after == before and after["kanban.db"] == (_sha(db), os.stat(db).st_mtime_ns)


def test_snapshot_sees_new_empty_directories(hermes_root):
    """The tree proofs compare path sets, so an empty directory a read created (e.g. plugin-data) must show."""
    before = _snapshot(hermes_root)
    (hermes_root / "plugin-data" / "hermes-mission-control").mkdir(parents=True)
    new = set(_snapshot(hermes_root)) - set(before)
    assert new == {"plugin-data/", "plugin-data/hermes-mission-control/"}
