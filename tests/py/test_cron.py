"""Cron health reader and the pure run-interval function (task 4.2; needs-you-queue "Run interval of a job")."""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone

import pytest

from mc_fixtures import NOW, load

cron = load("cron_read")
NY = "-05:00"


@pytest.mark.parametrize(("schedule", "last_run", "expected"), [
    ({"kind": "interval", "minutes": 240}, None, 14400),
    ({"kind": "interval", "minutes": 10}, None, 600),
    ({"kind": "cron", "expr": "0 9 * * 1"}, f"2026-11-30T09:00:00{NY}", 604800),  # weekly
    ({"kind": "cron", "expr": "0 7 * * *"}, f"2026-12-02T07:00:03{NY}", 86400),  # daily
    ({"kind": "cron", "expr": "0 7-22 * * *"}, f"2026-12-02T10:00:00{NY}", 3600),  # next fires 11:00, 12:00
    ({"kind": "cron", "expr": "0 7-22 * * *"}, f"2026-12-02T21:30:00{NY}", 9 * 3600),  # 22:00 then 07:00
    ({"kind": "cron", "expr": "0 7-22 * * *"}, f"2026-12-02T22:00:00{NY}", 3600),  # fires after 22:00: 07:00, 08:00
    ({"kind": "once", "run_at": f"2026-12-01T12:00:00{NY}"}, None, None),
    ({"kind": "cron", "expr": "not a cron"}, None, None),
    ({"kind": "interval", "minutes": 0}, None, None),
    ({"kind": "interval", "minutes": True}, None, None),
    ({"kind": "mystery"}, None, None),
    (None, None, None),
    ("0 7 * * *", None, None),
])
def test_run_interval_seconds(schedule, last_run, expected):
    assert cron.run_interval_seconds(schedule, last_run, None, NOW) == expected


def test_run_interval_falls_back_to_created_then_now():
    daily_at_23 = {"kind": "cron", "expr": "0 22-23 * * *"}
    created = "2026-12-01T22:30:00+00:00"  # never ran: fires 23:00, then 22:00 next day
    assert cron.run_interval_seconds(daily_at_23, None, created, NOW) == 23 * 3600
    now = int(datetime(2026, 12, 2, 22, 30, tzinfo=timezone.utc).timestamp())
    assert cron.run_interval_seconds(daily_at_23, None, None, now) == 23 * 3600
    assert cron.run_interval_seconds(daily_at_23, now, None, 0) == 23 * 3600  # epoch input is UTC


def test_run_interval_honors_iana_timezone():
    try:
        from zoneinfo import ZoneInfo
        ZoneInfo("America/New_York")
    except Exception:  # noqa: BLE001 - no tz database on this host (Windows without tzdata)
        pytest.skip("no IANA tz database")
    hourly = {"kind": "cron", "expr": "0 7-22 * * *"}
    # 02:30 UTC is 21:30 in New York: the next fires are 22:00 and 07:00 New York time
    assert cron.run_interval_seconds(hourly, "2026-12-03T02:30:00+00:00", None, NOW, "America/New_York") == 9 * 3600
    # read in its own offset (UTC), 02:30 is before 07:00: fires 07:00 and 08:00
    assert cron.run_interval_seconds(hourly, "2026-12-03T02:30:00+00:00", None, NOW) == 3600


@pytest.mark.parametrize(("deliver", "expected"), [
    ("inbox", True), ("INBOX", True), ("local, Inbox", True), ("origin", False), ("inboxes", False),
    ("bot-chat:ops", False), ("", False), (None, False), (["inbox"], False),
])
def test_delivers_to_inbox(deliver, expected):
    assert cron.delivers_to_inbox(deliver) is expected


def test_to_epoch():
    assert cron.to_epoch("2026-12-02T07:00:00-05:00") == int(datetime(2026, 12, 2, 12, tzinfo=timezone.utc).timestamp())
    assert cron.to_epoch("2026-12-02T12:00:00Z") == cron.to_epoch("2026-12-02T12:00:00+00:00")
    assert cron.to_epoch(1796160000.7) == 1796160000
    assert cron.to_epoch("garbage") is None and cron.to_epoch(None) is None and cron.to_epoch(True) is None


def _write(home, payload, *, raw: bytes | None = None):
    (home / "cron").mkdir(parents=True, exist_ok=True)
    path = home / "cron" / "jobs.json"
    path.write_bytes(raw if raw is not None else json.dumps(payload).encode("utf-8"))
    return path


JOB = {"id": "abc123def456", "name": "scout", "enabled": True,
       "schedule": {"kind": "interval", "minutes": 240, "display": "every 240m"},
       "last_run_at": "2026-12-02T05:00:00+00:00", "last_status": "error", "failure_streak": 2, "deliver": "inbox"}


@pytest.mark.parametrize("shape", [
    {"jobs": [JOB], "updated_at": "2026-12-02T05:00:01+00:00"},
    [JOB],
    {JOB["id"]: {k: v for k, v in JOB.items() if k != "id"}},
    {"jobs": {JOB["id"]: {k: v for k, v in JOB.items() if k != "id"}}},
])
def test_tolerant_shapes(tmp_path, shape):
    _write(tmp_path, shape)
    result = cron.read_profile("ops", tmp_path, NOW)
    assert result["state"] == "ok" and result["error"] is None
    (job,) = result["jobs"]
    assert job["id"] == "abc123def456" and job["interval_seconds"] == 14400 and job["failure_streak"] == 2
    assert job["last_run_at"] == cron.to_epoch("2026-12-02T05:00:00+00:00") and job["delivers_to_inbox"] is True


def test_bom_is_accepted(tmp_path):
    _write(tmp_path, None, raw=b"\xef\xbb\xbf" + json.dumps({"jobs": [JOB]}).encode())
    assert cron.read_profile("ops", tmp_path, NOW)["state"] == "ok"


def test_missing_file_is_no_jobs(tmp_path):
    assert cron.read_profile("dev", tmp_path, NOW) == {"profile": "dev", "state": "no_jobs", "error": None, "jobs": []}


@pytest.mark.parametrize("raw", [b"{not json", b'"a string"', b'{"jobs": 7}', b"\xff\xfe garbage"])
def test_invalid_file_is_unreadable(tmp_path, raw):
    _write(tmp_path, None, raw=raw)
    result = cron.read_profile("ops", tmp_path, NOW)
    assert result["state"] == "unreadable" and result["jobs"] == [] and result["error"]


def test_a_file_in_place_of_the_cron_directory_is_unreadable(tmp_path):
    (tmp_path / "cron").write_text("not a directory")
    result = cron.read_profile("ops", tmp_path, NOW)
    assert result["state"] == "unreadable" and result["jobs"] == [] and result["error"]


def test_jobs_json_that_is_a_directory_is_unreadable(tmp_path):
    (tmp_path / "cron" / "jobs.json").mkdir(parents=True)
    result = cron.read_profile("ops", tmp_path, NOW)
    assert result["state"] == "unreadable" and result["jobs"] == [] and result["error"]


def _stat_ok(stat, path) -> bool:
    try:
        stat(path)
    except OSError:
        return False
    return True


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX directory permissions")
@pytest.mark.skipif(hasattr(os, "geteuid") and os.geteuid() == 0, reason="root ignores permissions")
def test_unsearchable_cron_directory_is_unreadable(tmp_path):
    _write(tmp_path, [JOB])
    cron_dir = tmp_path / "cron"
    cron_dir.chmod(0)
    try:
        result = cron.read_profile("ops", tmp_path, NOW)
    finally:
        cron_dir.chmod(0o755)
    assert result["state"] == "unreadable" and result["jobs"] == []


def test_permission_denied_is_unreadable_not_no_jobs(tmp_path, monkeypatch):
    """Decision 2: only a truly absent jobs.json is "no scheduled jobs"; a file the backend cannot reach (here a
    permission error on stat, which Path.exists() would report as absent) is "job state unavailable"."""
    _write(tmp_path, [JOB])
    real_stat = os.stat

    def stat(path, *args, **kwargs):
        if os.fspath(path).endswith("jobs.json"):
            raise PermissionError(13, "Permission denied", os.fspath(path))
        return real_stat(path, *args, **kwargs)

    monkeypatch.setattr(os, "stat", stat)
    # POSIX os.path.exists() is os.stat() returning False on any OSError (EACCES included); Windows uses a native
    # check, so simulate the macOS host's semantics here.
    monkeypatch.setattr(os.path, "exists", lambda p: _stat_ok(stat, p))
    result = cron.read_profile("ops", tmp_path, NOW)
    assert result["state"] == "unreadable" and result["jobs"] == [] and "denied" in result["error"]


def test_bad_job_records_are_skipped_not_fatal(tmp_path):
    _write(tmp_path, {"jobs": [JOB, "junk", {"name": "no id"}, {"id": "x1", "failure_streak": "two",
                                                                "schedule": "every 5m"}]})
    result = cron.read_profile("ops", tmp_path, NOW)
    assert [j["id"] for j in result["jobs"]] == ["abc123def456", "x1"]
    odd = result["jobs"][1]
    assert odd["failure_streak"] == 0 and odd["interval_seconds"] is None and odd["schedule"]["display"] == "every 5m"
    assert odd["name"] == "x1" and odd["enabled"] is True and odd["paused"] is False


def test_paused_and_disabled(tmp_path):
    _write(tmp_path, {"jobs": [{**JOB, "enabled": False}, {**JOB, "id": "p1", "state": "paused"},
                               {**JOB, "id": "p2", "paused_at": "2026-12-01T00:00:00+00:00"}]})
    jobs = cron.read_profile("ops", tmp_path, NOW)["jobs"]
    assert [(j["enabled"], j["paused"]) for j in jobs] == [(False, False), (True, True), (True, True)]


def test_one_profile_failing_never_fails_the_rest(tmp_path, monkeypatch):
    good, bad = tmp_path / "good", tmp_path / "bad"
    _write(good, {"jobs": [JOB]})
    _write(bad, {"jobs": [JOB]})
    real = cron.read_profile

    def flaky(profile, home, now):
        if profile == "bad":
            raise RuntimeError("boom")
        return real(profile, home, now)

    monkeypatch.setattr(cron, "read_profile", flaky)
    out = cron.read_all({"good": good, "bad": bad}, NOW)
    assert [p["state"] for p in out] == ["ok", "unreadable"]
