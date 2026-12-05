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
    "open_mode": "ro",                  // "ro" | "query_only" | "immutable" (carry-in a); null when ok=false before open
    "cards": [ /* NeedsYouCard: blocked-on-a-person and review cards only, see below */ ],
    "bots": {                           // one entry per (lowercased) assignee on the board; unassigned cards count only in totals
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

Archived cards are ignored everywhere. Every other card is counted in exactly one bucket (a card with an unknown
status in none). A blocked card's kind decides its bucket: needs_input | capability | NULL → `blocked_person`,
anything else → `waiting_cards_time`.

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
  "session_id": "20261203_…",          // tasks.session_id or the latest run's session, for "Open thread"; may be null
  "open_parents": 0                    // parent cards not done/archived (task_links; a missing parent is not counted); 0 when none
}
```

The page applies the inclusion rule again (defense in depth); the backend sends only blocked cards with
kind needs_input/capability/NULL and review cards.

### ActiveCard

`{ "id", "title", "status": "running" | "ready", "latest": "short status line" | null, "since": epoch }`
(`latest` = the newest comment body's first line, else the newest event kind, at most 140 chars; `since` =
`started_at` for running, else the newest event's `created_at`, else the card's `created_at`).

NeedsYouCard ordering: oldest `since` first, ties by id. For a blocked card `reason` is the block event's
`reason` (a `gave_up` event's `error`), falling back to `tasks.last_failure_error`; `session_id` falls back to a
`session_id` key in the latest runs' `metadata`.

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

Job fields: `name` falls back to the id; `enabled` is false only when the file says `false`; `paused` =
`state == "paused"` or a `paused_at`; `failure_streak` defaults to 0; `delivers_to_inbox` = the comma-separated
`deliver` has an `inbox` token (case-insensitive). Records without an `id` are skipped. `jobs.json` may be
`{jobs: [...]}`, a bare list, or an id-keyed map, with or without a BOM.

Interval rule (needs-you-queue "Run interval of a job"): interval kind = minutes × 60; cron kind = gap
between the two fire times after `last_run_at` (or `created_at` when never run; or `now` when neither) via
croniter, with `now` passed in; once kind = `null`, which the page's classifier treats as ≥ 24 h. Cron fire
times are computed in the offset recorded in the job's ISO timestamp (or the job's IANA `timezone` when set);
"after" is strict, so a run at exactly 22:00 of `0 7-22 * * *` gives 07:00 → 08:00 = 3600.

## Ask block in `reason` (parsed by the page, not the backend)

The backend passes `reason` through verbatim; `src/core/ask-block.ts` parses it (README "The ask-block format").
Limits: question 200, option label 60, option text 240, option count 4, recommendation rationale 240, why 2,000.
`OPTIONS:` is either `key=Label | key=Label` or the lettered form `(A) text (B) text`. Lettered rule (normative
text: `openspec/changes/revise-mission-control-ui/specs/ask-block-convention/spec.md`):

- Applies only to the `OPTIONS:` and `RECOMMEND:` values of a block with an `ASK:` line. Key=label is tried first,
  whenever the OPTIONS value contains `=` before its first `(A)` marker.
- **Lettered OPTIONS.** After trimming, the value must start with `(A)` (or `(a)`). A marker is `(X)` at the start
  of the value or after whitespace, where X is the next letter of the alphabet after the previous marker (any
  case); any other parenthesised text (`(see C)`, or `(C)` when B is expected) is part of the current option.
  Option text is the trimmed text between markers (capped at 240); the key is the lowercase letter; the label is
  the text through its first sentence break (`.`, `?` or `!` followed by whitespace or the end), minus a terminal
  `.`, capped at 60 with "…". Fewer than 2 options or an empty option text is invalid (question, reply box, no
  buttons); more than 4 is too many.
- **RECOMMEND with lettered options** matches `^\(?([A-Za-z])\)?(?=[\s.,:;)]|$)`; the lowercased letter is the key
  and must name a parsed option, else "recommendation unclear". The text after the letter and its punctuation is
  the rationale (capped at 240). `yes`, `no` or anything else is "recommendation unclear".
- **Never guess**: no options from prose, no other styles (`A)`, `1.`, `a/b`).
- **Decision**: `POST /cards/{id}/answer` with `"decision": "a"` and the (possibly cut) label, e.g.
  `DECISION: a (Upload the EPUB as a new Dock file, finalize it, then disca…)`; the full option text goes in
  `note` (first paragraph) when the label says less than the option.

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
archived entries dropped first, also to stay under the size cap), file ≤ 256 KB (a larger file reads as
unreadable). Each write prunes expired snoozes and snoozes for
`card:` keys whose card is done or gone. Atomic: inter-process lock file, re-read, temp file in the same
directory, flush + fsync, `os.replace`.
Errors: 422 `{ "error": "invalid", "detail": "…" }`; 503 `{ "error": "busy" }` when the lock is not acquired in
10 s; 500 `{ "error": "write_failed" }`. A corrupt or missing file is replaced by valid content on the next write.

## Card actions (POST, the only kanban writes; all via `hermes kanban --board default <verb>`)

| Route | Body | Effect | Errors |
|---|---|---|---|
| `POST /cards/{id}/answer` | `{ "event_id": 4812, "decision": "keep-both", "label": "Keep both, link as related", "note": "…" }` (yes/no: `"decision": "yes"`, no label) | comment `DECISION: keep-both (Keep both, link as related)` (+ `\n\n<note>`), then `unblock` once; an identical `DECISION:` comment already added after that block event is not repeated | 404 unknown card; 409 `{ "error": "stale" }` when not blocked or the latest block event id ≠ `event_id`; 502 when the CLI fails (body has `step`) |
| `POST /cards/{id}/reply` | `{ "event_id": 4812, "text": "…" }` | comment only; card stays blocked | 404; 409 stale; 422 empty text |
| `POST /cards/{id}/resume` | `{ "event_id": 4812, "text": "…" }` (`text` optional; absent, `null` or blank = Resume without reply) | comment `<text>` (skipped when absent, or when an identical `mason` comment already exists since that block event), then `unblock` once; `card.status` is `ready`, or `todo` while `open_parents` > 0 | 404; 409 stale; 422 invalid body; 502 `step: "comment"` (unblock not run, nothing written) or `step: "unblock"` (the comment is on the card; retry with the same body only unblocks) |
| `POST /cards/{id}/review` | `{ "event_id": 5120, "action": "accept" \| "changes", "note": "…" }` | accept: (note comment if any) + `complete`; changes: comment (note or "Changes requested") then `reopen-review` | 404; 409 when not in review or stale |

Execution: the verbs run **in-process** through Hermes's own `hermes_cli.kanban` entry point (same parser, gates and
output as the CLI; ~10 ms) when this backend runs inside Hermes. Starting `hermes` as a subprocess costs ~2 s per
verb (an answer runs two), which was the 5-10 s wait on Needs-you actions. The subprocess remains the fallback when
`hermes_cli.kanban` cannot be imported, when `HERMES_KANBAN_TASK` is set in the environment, and whenever
`MC_HERMES_CLI` is set. The import is dynamic and guarded (`importlib`), so the backend stays stdlib-only.

Comments are authored with `--author mason` (stable label; the CLI default would record `default`).
Text is passed after `--` so a leading `-` is never read as a flag. Every response: `{ "ok": true, "card": { "id", "status" } }`
(`status` re-read after the write; `null` if the re-read fails).

Error bodies: 404 `{ "error": "not_found" }`; 409 `{ "error": "stale", "status", "event_id" }` (the card's current
status and latest event id); 422 `{ "error": "invalid", "detail" }`; 502 `{ "error": "cli_failed", "step", "code"?, "detail" }`
where `step` is `comment` | `unblock` | `complete` | `reopen-review`; 503 `{ "error": "kanban_unavailable" }`.
Answer and resume: when the read-only re-check before `unblock` fails after a comment is on the card (written by this
request or already there), its error says so: 409 `{ "error": "stale", "status", "event_id", "step": "unblock",
"comment_saved": true }`, or 503 `{ "error": "kanban_unavailable", "step": "unblock", "comment_saved": true, "detail" }`
when the board cannot be opened or read for it. A resume without text has no comment and keeps the plain bodies.
The page treats any `step` other than `comment` as "the comment is saved": a 409 refreshes the card without putting
the text back in the box; any other error offers to finish the move (Retry resume; or choose again, with the text put back in an
empty box so the same choice re-sends the identical body and the saved comment is skipped).
The decision key must be lowercase kebab-case (≤ 64), the label one line ≤ 60 chars, notes/text ≤ 4000 chars.
Retry safety: the answer, resume and review routes skip a comment when an identical comment by `mason` already
exists at or after the current block/review event (so a retry after a failed `unblock`/`complete` does not repeat
it); a reply is never deduplicated.

Concurrency (answer and resume): each card maps to one of a fixed array of 64 `threading.Lock`s (by `crc32` of the task id, so the array never grows; two cards sharing a stripe just serialize), the card's lock
held across the conflict check, the comment-or-skip step and `unblock`, so two requests for the same card in one
backend process run one after the other: the second sees the first's comment (and skips it) or the card no longer
blocked (409). The lock is per backend process. Across processes (two hosts serving the same board) the race is
bounded by a read-only re-check of the block event immediately before `unblock`, after the comment: if the card is
no longer blocked or its latest block event id changed, the route returns 409 stale (with `step: "unblock"` and
`comment_saved: true` when there is a comment) and does not unblock (the comment stays on the card). The window left is the time between that re-check and the `unblock` call.

### Verified CLI argv (Hermes v0.23.6, Windows, temp board via `HERMES_KANBAN_HOME`; 2026-12-03)

The plugin host runs `[sys.executable, "-m", "hermes_cli.main", "kanban", "--board", "default", …]` with
`HERMES_KANBAN_TASK` removed and cwd = the root home. Each command below ran against a throwaway board
(`HERMES_KANBAN_HOME`/`HERMES_KANBAN_DB` → a temp dir; `--board default` resolves to `<HERMES_KANBAN_HOME>/kanban.db`)
and is re-run by `tests/py/test_cli_integration.py` when `hermes` is on PATH:

| Action | argv after the prefix | Observed |
|---|---|---|
| answer | `comment <id> --author mason -- "DECISION: keep-both (Keep both)

-note"`, then `unblock <id>` | rc 0, `Comment added to <id>`; `show --json` comment `author: "mason"`, body exact (newlines and leading `-` kept); `Unblocked <id>`, status `ready`. A second `unblock` gives rc 1 `cannot unblock … (not blocked/scheduled?)`, which the stale check prevents |
| reply | `comment <id> --author mason -- "<text>"` | rc 0; card stays `blocked` |
| resume | (`comment <id> --author mason -- "<text>"`), then `unblock <id>` | rc 0; status `ready`, or `todo` when a parent is open (`link <parent> <id>` on a blocked card keeps it `blocked`). A retry after success is 409 stale (2026-12-03) |
| review accept | (`comment <id> --author mason -- "<note>"`), then `complete <id>` | rc 0, `Completed <id>`; event `completed` with summary "Review approved without additional evidence." |
| review changes | `comment <id> --author mason -- "Changes requested"`, then `reopen-review <id>` | rc 0, `Reopened <id>`; event `review_reopened {status: ready, implementer}`; assignee restored |
