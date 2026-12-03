"""Cron health per profile: a plain, tolerant read of ``<profile home>/cron/jobs.json``.

Never locks or rewrites the file (``cron.jobs`` is not a published module, so the file is read directly, as
``docs/research/kanban-and-cron.md`` section 3 describes). Timestamps become epoch seconds.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

try:  # a Hermes core dependency; optional so a missing install degrades to "interval unknown"
    from croniter import croniter
except ImportError:  # pragma: no cover
    croniter = None

MAX_JOBS_BYTES = 8 * 1024 * 1024


def to_epoch(value) -> int | None:
    """ISO 8601 (with offset; naive is read as local time) or a number -> epoch seconds; else None."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return int(value)
    if isinstance(value, datetime):
        return int(value.timestamp())
    if isinstance(value, str) and value.strip():
        try:
            return int(datetime.fromisoformat(value.strip().replace("Z", "+00:00")).timestamp())
        except ValueError:
            return None
    return None


def _as_datetime(value, tz: str | None = None) -> datetime | None:
    """Keep the ISO string's own offset (the Hermes timezone the job was written in) so cron fire times are
    computed where the scheduler computes them; an IANA ``tz`` overrides it."""
    moment = None
    if isinstance(value, datetime):
        moment = value if value.tzinfo else value.astimezone()
    elif isinstance(value, str) and value.strip():
        try:
            moment = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        except ValueError:
            moment = None
        if moment is not None and moment.tzinfo is None:
            moment = moment.astimezone()
    elif isinstance(value, (int, float)) and not isinstance(value, bool):
        moment = datetime.fromtimestamp(value, timezone.utc)
    if moment is not None and tz:
        try:
            from zoneinfo import ZoneInfo
            moment = moment.astimezone(ZoneInfo(tz))
        except Exception:  # noqa: BLE001 - unknown zone name or no tzdata: keep the recorded offset
            pass
    return moment


def run_interval_seconds(schedule, last_run_at, created_at, now, tz: str | None = None) -> int | None:
    """Pure: the run interval used by the failure threshold (needs-you-queue "Run interval of a job").

    interval kind -> minutes x 60; cron kind -> gap between the two fire times after ``last_run_at`` (else
    ``created_at``, else ``now``); once / unknown -> None (the page treats None as >= 24 h). Times may be
    epoch seconds, ISO strings or datetimes."""
    if not isinstance(schedule, dict):
        return None
    kind = schedule.get("kind")
    if kind == "interval":
        minutes = schedule.get("minutes")
        if isinstance(minutes, bool) or not isinstance(minutes, (int, float)) or minutes <= 0:
            return None
        return int(minutes * 60)
    if kind != "cron" or croniter is None:
        return None
    expr = schedule.get("expr")
    if not isinstance(expr, str) or not expr.strip():
        return None
    base = None
    for candidate in (last_run_at, created_at, now):
        base = _as_datetime(candidate, tz)
        if base is not None:
            break
    if base is None:
        return None
    try:
        it = croniter(expr.strip(), base)
        first = it.get_next(datetime)
        second = it.get_next(datetime)
    except Exception:  # noqa: BLE001 - croniter raises several types for a bad expression
        return None
    return int((second - first).total_seconds())


def delivers_to_inbox(deliver) -> bool:
    if not isinstance(deliver, str):
        return False
    return any(token.strip().lower() == "inbox" for token in deliver.split(","))


def _str_or_none(value) -> str | None:
    return value if isinstance(value, str) and value else None


def _schedule(job: dict) -> dict:
    raw = job.get("schedule")
    raw = raw if isinstance(raw, dict) else {}
    minutes = raw.get("minutes")
    display = _str_or_none(raw.get("display")) or _str_or_none(job.get("schedule_display"))
    if display is None and isinstance(job.get("schedule"), str):
        display = job["schedule"]
    return {
        "kind": _str_or_none(raw.get("kind")),
        "minutes": minutes if isinstance(minutes, (int, float)) and not isinstance(minutes, bool) else None,
        "expr": _str_or_none(raw.get("expr")),
        "run_at": to_epoch(raw.get("run_at")),
        "display": display,
    }


def job_view(job: dict, now: int) -> dict | None:
    job_id = job.get("id")
    if not isinstance(job_id, (str, int)) or isinstance(job_id, bool) or str(job_id) == "":
        return None
    streak = job.get("failure_streak")
    state = job.get("state")
    return {
        "id": str(job_id),
        "name": _str_or_none(job.get("name")) or str(job_id),
        "enabled": job.get("enabled") is not False,
        "paused": state == "paused" or bool(job.get("paused_at")),
        "schedule": _schedule(job),
        "interval_seconds": run_interval_seconds(job.get("schedule"), job.get("last_run_at"),
                                                 job.get("created_at"), now, _str_or_none(job.get("timezone"))),
        "last_run_at": to_epoch(job.get("last_run_at")),
        "next_run_at": to_epoch(job.get("next_run_at")),
        "created_at": to_epoch(job.get("created_at")),
        "last_status": _str_or_none(job.get("last_status")),
        "last_error": _str_or_none(job.get("last_error")),
        "last_delivery_error": _str_or_none(job.get("last_delivery_error")),
        "failure_streak": int(streak) if isinstance(streak, (int, float)) and not isinstance(streak, bool) else 0,
        "delivers_to_inbox": delivers_to_inbox(job.get("deliver")),
    }


def _job_list(data) -> list | None:
    """``{"jobs": [...]}``, a bare list, or an id-keyed map (the shapes ``cron.jobs`` loads)."""
    if isinstance(data, list):
        return data
    if not isinstance(data, dict):
        return None
    jobs = data.get("jobs") if "jobs" in data else data
    if isinstance(jobs, list):
        return jobs
    if isinstance(jobs, dict):
        return [{"id": key, **value} if "id" not in value else value
                for key, value in jobs.items() if isinstance(value, dict)]
    return None


def read_profile(profile: str, home: Path, now: int) -> dict:
    path = Path(home) / "cron" / "jobs.json"
    # Only a file that is truly absent is "no scheduled jobs" (healthy). Any other failure to reach it (permission
    # denied on the file or its directory, a directory in its place, a file where the cron directory should be) is
    # "unreadable": Path.exists() would report some of those as absent and hide the gap.
    try:
        size = path.stat().st_size
    except FileNotFoundError:
        cron_dir = path.parent
        if cron_dir.exists() and not cron_dir.is_dir():  # Windows reports a file in its place as "not found"
            return {"profile": profile, "state": "unreadable", "error": "jobs.json unreadable: cron is not a directory",
                    "jobs": []}
        return {"profile": profile, "state": "no_jobs", "error": None, "jobs": []}
    except OSError as exc:
        return {"profile": profile, "state": "unreadable", "error": f"jobs.json unreadable: {exc}"[:200],
                "jobs": []}
    try:
        if size > MAX_JOBS_BYTES:
            raise ValueError("jobs.json is too large")
        with open(path, encoding="utf-8-sig") as handle:  # read-only; the file may carry a BOM
            data = json.load(handle)
    except (OSError, ValueError) as exc:
        return {"profile": profile, "state": "unreadable", "error": f"jobs.json unreadable: {exc}"[:200],
                "jobs": []}
    jobs = _job_list(data)
    if jobs is None:
        return {"profile": profile, "state": "unreadable", "error": "jobs.json has an unknown shape", "jobs": []}
    views = [view for view in (job_view(job, now) for job in jobs if isinstance(job, dict)) if view is not None]
    return {"profile": profile, "state": "ok", "error": None, "jobs": views}


def read_all(homes: dict[str, Path], now: int) -> list[dict]:
    out = []
    for profile, home in homes.items():
        try:
            out.append(read_profile(profile, home, now))
        except Exception as exc:  # noqa: BLE001 - one profile never fails the payload
            out.append({"profile": profile, "state": "unreadable", "error": f"{type(exc).__name__}"[:200],
                        "jobs": []})
    return out
