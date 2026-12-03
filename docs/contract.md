# Backend ↔ page contract (v1)

The single source of truth for the JSON the backend half (`dashboard/plugin_api.py`, mounted at
`/api/plugins/hermes-mission-control/`) returns and accepts, and that the TypeScript core types/guards
(`src/core/types.ts`, `src/core/guards.ts`) validate. Both halves are tested against the fixtures in
`tests/fixtures/` (JSON shared by pytest and node:test). Research behind it: `docs/research/`.

Conventions: every timestamp from the backend is **epoch seconds (number)**; `jobs.json` ISO strings
are converted by the backend (`null` when absent or unparsable). Bots/profiles are lowercase names.
Unknown extra fields are ignored by the guards (forward compatible); missing required fields make the
guard reject that item (dropped and counted in `dropped`), never the whole payload.

## GET /summary

```jsonc
{
  "version": 1,
  "generated_at": 1796160000,          // backend clock, epoch s
  "kanban": {
    "ok": true,                         // false => labeled gap; all kanban fields below empty
    "error": null,                      // short reason when ok=false ("kanban.db not found", ...)
    "open_mode": "ro",                  // "ro" | "query_only" | "immutable" (carry-in a)
    "cards": [ /* NeedsYouCard: blocked-on-a-person and review cards only, see below */ ],
    "bots": {                           // one entry per assignee seen on the board (plus none)
      "librarian": {
        "running": 0, "ready": 0, "todo": 0, "triage": 0, "scheduled": 0, "review": 0,
        "blocked_person": 3,            // blocked with kind needs_input | capability | NULL
        "waiting_cards_time": 0,        // blocked with kind dependency | transient, plus todo cards with an open parent
        "done": 12,
        "active": [ /* ActiveCard, up to 3: running first, then ready, newest first */ ]
      }
    },
    "totals": {                         // whole board; same buckets as bots
      "running": 1, "ready": 0, "todo": 4, "triage": 0, "scheduled": 2, "review": 1,
      "blocked_person": 6, "waiting_cards_time": 0, "done": 101
    },
    "recent_done": [ { "id": "t_…", "title": "…", "assignee": "ops", "completed_at": 1796150000 } ]
                                        // done in the last 7 days, newest first, max 200
  },
  "cron": [ /* CronProfile per profile home found under the root, see below */ ],
  "profiles": ["default", "dev", "librarian", "ops"]   // profile homes found (root = default)
}
```

`waiting_cards_time` + `blocked_person` + `todo` never double count: a todo card with an open parent is
counted only in `waiting_cards_time`; `todo` is the rest. `scheduled` is its own figure.

### NeedsYouCard

```jsonc
{
  "id": "t_3b3fb006",
  "title": "Merge duplicate Kierkegaard editions",
  "assignee": "librarian",             // null when unassigned
  "status": "blocked",                 // "blocked" | "review"
  "block_kind": "needs_input",         // "needs_input" | "capability" | null   (blocked only)
  "event_id": 4812,                    // latest blocked/gave_up event id (blocked) or review_requested id (review); null if none
  "since": 1796000000,                 // created_at of that event (falls back to the card's created_at)
  "reason": "ASK: …",                  // block reason (blocked) or review summary (review); may be null
  "review_summary_full": null,         // review: full summary from the closing task_runs row, else null
  "session_id": "20261203_…"           // tasks.session_id or the latest run's session, for "Open thread"; may be null
}
```

The page applies the inclusion rule again (defense in depth); the backend sends only blocked cards with
kind needs_input/capability/NULL and review cards.

### ActiveCard

`{ "id", "title", "status": "running" | "ready", "latest": "short status line" | null, "since": epoch }`
(`latest` = the newest comment body's first line, else the newest event kind, at most 140 chars).

### CronProfile

```jsonc
{
  "profile": "ops",
  "state": "ok",                       // "ok" | "no_jobs" (no jobs.json: "no scheduled jobs") | "unreadable"
  "error": null,
  "jobs": [ {
    "id": "a1b2c3d4e5f6", "name": "infra scout",
    "enabled": true, "paused": false,
    "schedule": { "kind": "interval", "minutes": 240, "expr": null, "run_at": null, "display": "every 240m" },
    "interval_seconds": 14400,         // computed by the backend (croniter for cron; null for once / unknown)
    "last_run_at": 1796140800, "next_run_at": 1796155200, "created_at": 1790000000,
    "last_status": "error",            // ok | error | delivery_failed | cancelled | blocked_config | delivery_queued | null
    "last_error": "…", "last_delivery_error": null,
    "failure_streak": 1,
    "delivers_to_inbox": true
  } ]
}
```

Interval rule (needs-you-queue "Run interval of a job"): interval kind = minutes × 60; cron kind = gap
between the two fire times after `last_run_at` (or `created_at` when never run; or `now` when neither) via
croniter, with `now` passed in; once kind = `null`, which the page's classifier treats as ≥ 24 h.

## GET /state → StateResponse

```jsonc
{
  "ok": true,                         // false when the file was unreadable/invalid (state is then empty)
  "label": null,                      // "saved state unreadable" when ok=false
  "state": {
    "version": 1,
    "snoozes": [ { "key": "card:t_3b3fb006", "until": 1796200000 } ],
    "archived": [ "report:default:20261203_070000_abcd" ],
    "last_visit_at": 1796120000       // null when never set
  }
}
```

Item keys: `card:<task id>`, `approval:<profile>:<session id>:<request id>`,
`clarify:<profile>:<session id>:<request id>`, `job:<profile>:<job id>`, `report:<profile>:<session id>`.

## PUT /state (one allow-listed operation per call) → StateResponse

```jsonc
{ "op": "snooze", "key": "card:t_…", "until": 1796200000 }
{ "op": "unsnooze", "key": "card:t_…" }
{ "op": "archive", "key": "report:default:…" }
{ "op": "unarchive", "key": "report:default:…" }
{ "op": "set_last_visit", "at": 1796160000 }
```

Validation: unknown `op` or extra keys → 422; key must match `^(card|approval|clarify|job|report):[A-Za-z0-9_.:\-]{1,200}$`;
`until`/`at` must be within [now − 1 day, now + 60 days]. Limits: ≤ 500 snoozes, ≤ 2000 archived (oldest
archived entries dropped first), file ≤ 256 KB. Each write prunes expired snoozes and snoozes for
`card:` keys whose card is done or gone. Atomic: inter-process lock file, re-read, temp file in the same
directory, flush + fsync, `os.replace`.

## Card actions (POST, the only kanban writes; all via `hermes kanban --board default <verb>`)

| Route | Body | Effect | Errors |
|---|---|---|---|
| `POST /cards/{id}/answer` | `{ "event_id": 4812, "decision": "keep-both", "label": "Keep both, link as related", "note": "…" }` (yes/no: `"decision": "yes"`, no label) | comment `DECISION: keep-both (Keep both, link as related)` (+ `\n\n<note>`), then `unblock` once; an identical `DECISION:` comment already added after that block event is not repeated | 404 unknown card; 409 `{ "error": "stale" }` when not blocked or the latest block event id ≠ `event_id`; 502 when the CLI fails (body has `step`) |
| `POST /cards/{id}/reply` | `{ "event_id": 4812, "text": "…" }` | comment only; card stays blocked | 404; 409 stale; 422 empty text |
| `POST /cards/{id}/review` | `{ "event_id": 5120, "action": "accept" \| "changes", "note": "…" }` | accept: (note comment if any) + `complete`; changes: comment (note or "Changes requested") then `reopen-review` | 404; 409 when not in review or stale |

Comments are authored with `--author mason` (stable label; the CLI default would record `default`).
Text is passed after `--` so a leading `-` is never read as a flag. Every response: `{ "ok": true, "card": { "id", "status" } }`.
