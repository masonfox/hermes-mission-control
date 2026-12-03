# Design

## Context

Facts verified in the hermes-agent source on the Mac mini (not assumed):

- **Desktop plugin SDK** (`website/docs/developer-guide/desktop-plugin-sdk.md`): a page is `ROUTES_AREA` with `data.path` and a `render`; a nav row is `SIDEBAR_NAV_AREA`. A disk plugin is one uncompiled ESM file that may import only `@hermes/plugin-sdk`, `react`, `react/jsx-runtime`. The plugin ships as a unified package: `plugin.yaml`, `dashboard/manifest.json` + `plugin_api.py` (FastAPI `router`, mounted at `/api/plugins/<id>/`), and `desktop/plugin.js`. Both halves are opt-in: the desktop half is toggled in Capabilities, the Python half needs `plugins.enabled`. The backend runs in the gateway process, so it can import hermes-agent modules. `ctx.rest` is scoped to the plugin's own namespace, `ctx.socket` is a no-op on OAuth remotes, and `host.profileRoutes()` + `host.requestProfile()` reach other profiles' gateways.
- **Inbox** (`cron/inbox.py`, `gateway/session_inbox.py`): a filed run is its own session, marked `cron_inbox` with job id, name, delivery time, and a 280-character preview, and unread through the session's read watermark. `inbox.list` (≤200 items) and `inbox.read` are per-profile; a message submitted to a finished inbox run is converted once into an interactive chat (`continue_if_inbox`), allowed from the `gui` surface, which Desktop and the web app both are.
- **Kanban** (`hermes_cli/kanban_db.py`): one shared `~/.hermes/kanban.db`, `connect()` can open `?mode=ro`. Statuses include running, ready, todo, blocked, review, scheduled, done, archived. A block has a typed `block_kind` (`dependency`, `needs_input`, `capability`, `transient`, or NULL for legacy); a `dependency` block is routed to `todo`, never `blocked`. The block reason is free text in the `blocked` event payload. Live board today: `blocked`+needs_input 2, blocked untyped 4, todo+needs_input 1.
- **Cron job state** (`<profile>/cron/jobs.json`): per job `last_run_at`, `last_status`, `last_error`, `last_delivery_error`, `failure_streak`, `next_run_at`, `deliver`, `monitor_script`. Diff-gated jobs run an agent and file an Inbox item only when the monitor output changes, so quiet runs leave neither an Inbox item nor a session row.
- **Gateway contract**: `approval.pending` (per session), `approval.respond`, `clarify.respond`, `prompt.submit`, `session.list`, and the events `approval.request`/`approval.cancelled`/`cron.changed`.

## Goals / Non-Goals

**Goals:**
- Answer "what needs me, and is everything else moving?" at a glance, in under a minute, in Desktop, web, and phone browser.
- Make Needs-you items decision-ready: question, options, recommendation, and a one-click answer that bots can act on unambiguously.
- Keep the page a pure lens: no new data store, no model calls, every write routed through the same core path the native UI uses.

**Non-Goals:**
- Replacing the native Inbox or the kanban board; changing hermes-agent, the kanban schema, or cron.
- AI-written summaries, push notifications, editing cards beyond the allow-listed actions, multi-user support.
- Showing cron jobs whose delivery is not the Inbox (other delivery targets keep their own channels).

## Decisions

### D1. Already-made decisions (recorded, not reopened)

| # | Decision | Where it lands |
|---|---|---|
| 1 | Keep the native Inbox; Reports come from `inbox.list`/`inbox.read` and the continue path | `reports-feed`, `mission-control-data-access` |
| 2 | Read-only aggregation of kanban.db plus each profile's sessions/inbox; no new DB; no model calls | `mission-control-data-access` |
| 3 | Headline built from a template | `mission-control-page` (Template headline) |
| 4 | Failure = quiet In-flight note while retry pending; moves to Needs you after retry also fails; one home per event | `in-flight-rollup`, `needs-you-queue` |
| 5 | Needs you = needs_input cards, review cards, pending approvals/clarify, failed-after-retry; not dependency/time blocks | `needs-you-queue` (Inclusion rule) |
| 6 | Cards shown as "Card title (t_id)", id dim and smaller | `mission-control-page` (Card naming) |

### D2. The six fixes on the round-2 mockups

| # | Fix | Where it lands |
|---|---|---|
| 1 | One button per option, recommended filled; "Approve" only for yes/no | `needs-you-queue` (Either/or decisions) |
| 2 | Totals split into waiting-on-you vs waiting-on-cards/time; "blocked" not used bare | `in-flight-rollup` (Board totals) |
| 3 | Report reply box is empty with placeholder only | `reports-feed` (Continue the conversation) |
| 4 | "Approve with note" enabled only after text is typed, stated in the UI | `needs-you-queue` (Reply box and note gating) |
| 5 | Keyboard focus (left bar + ring) vs expanded (tint + chevron) differ | `mission-control-page` (Keyboard model) |
| 6 | One time format: 12-hour with AM/PM, compact durations | `mission-control-page` (Single time format) |

### D3. Architecture: two halves, one thin contract

- **Python half** (`dashboard/plugin_api.py`): `GET /summary` returns, in one JSON payload, the kanban-derived data (Needs-you cards, review cards, per-bot counts, board totals, active cards, recently done) and the cron job health per profile. It imports `hermes_cli.kanban_db`, opens `connect()` in `mode=ro`, and reads each profile's `jobs.json` with plain read-only file reads. Handlers are sync `def` (thread pool) so they never block the gateway event loop.
- **Write routes** are a separate router module (`actions.py`), the only code allowed to mutate: `POST /cards/{id}/answer` (decision comment + unblock), `POST /cards/{id}/review` (accept or request changes). They call the same core kanban functions the Kanban plugin's PATCH route uses and re-check the card's block event id first (conflict if stale). A static test asserts no GET handler can import or reach them.
- **Desktop half** (`desktop/plugin.js`): authored as TypeScript/React, bundled by esbuild into one ESM file (automatic JSX runtime, `@hermes/plugin-sdk`, `react`, `react/jsx-runtime` as externals) because a disk plugin cannot import other files. It calls `ctx.rest('/summary')`, and per profile route `host.requestProfile(route, 'inbox.list')`, `approval.pending`, and `session.list`. Gateway RPC is used for anything session-shaped; the backend is used for anything kanban- or file-shaped. Queries go through the shared React Query client with a ≥15 s interval plus invalidation on `cron.changed` and plugin events, and polling alone suffices when sockets are unavailable.
- **Pure core**: classification (inclusion rules, retry pending vs failed, stale), the headline template, the ask-block parser, and time formatting are pure functions with unit tests, shared by the UI and covered by fixtures built from the live shapes above.

### D4. Data sources and read-only guarantees

| Data | Source | Access | Guarantee |
|---|---|---|---|
| Cards, status, block kind, block reason, review, links, events, recent done | `~/.hermes/kanban.db` | `kanban_db.connect()` with `mode=ro` URI | Test against a read-only (0444) copy: queries succeed, file hash and mtime unchanged |
| Cron health (last run, status, delivery error, failure streak, next run) | `<profile>/cron/jobs.json` | read-only file read, tolerant JSON parse | Never locks, never rewrites; missing/invalid file becomes a labeled gap |
| Reports | `inbox.list` per profile | gateway RPC, read | Same data and read state as the native Inbox |
| Pending approvals/clarify | `approval.pending` per live session, plus `approval.request`/`clarify` events | gateway RPC/events, read | Redacted command as supplied by the gateway |
| Which sessions are live | `session.list` per profile | gateway RPC, read | List only |
| Last-visit time, snoozes, archived reports | `ctx.storage` (client) | local | Never leaves the browser/app; never shared |

Writes (allow-list, all user-initiated, all via core paths): answer card, review accept/request changes, `approval.respond`, `clarify.respond`, `inbox.read`, `prompt.submit`. Nothing else may write, enforced by a test that greps the backend and fails on unlisted mutating calls.

### D5. Answer to the open question: where recommendation and options come from

**Recommendation: a plain-text "ask block" convention in the existing block reason, with graceful fallback.** No schema change, no core change, no model call.

```
ASK: Merge or keep both editions?
OPTIONS: keep-both=Keep both, link as related | merge=Merge editions
RECOMMEND: keep-both
WHY: The Essential Kierkegaard is an anthology containing Fear and Trembling; the editions differ.

(free-text detail for the thread...)
```

Rules (full text in `ask-block-convention`): the leading labeled lines are parsed; `OPTIONS` is absent for a yes/no question (`RECOMMEND: yes|no`); at most four options; invalid anything → free text. Mason's answer is written back as a card comment `DECISION: keep-both (Keep both, link as related)` plus any note, then the card is unblocked, so the bot gets a machine-readable answer instead of parsing chat.

**Fallback** for today's free-text reasons (every existing block reason is free text): the card still appears; the first sentence is the question; there are no decision buttons and no recommendation; Mason gets reply + Open thread. We never guess options from prose.

**What the bots must change** (a follow-up task group, not part of rendering):
1. **All four bots** (default, ops, dev, librarian): load a shared instruction snippet ("when you block with `needs_input`, start the reason with the ask block") — put it in the kanban worker/orchestrator guidance each profile already loads, or a small shared skill the profiles pin.
2. **Resume rule**: on respawn, read the newest `DECISION:` comment on the card and act on it without re-asking.
3. **Review cards**: when requesting review, state the recommended verdict in the `kanban_request_review` summary as `RECOMMEND: accept|changes` on its first line so a Review item can show a recommendation.
4. **Librarian/ops cron prompts** that open cards for Mason (e.g. series-audit, ingest checks): emit the ask block in the card body they file.
5. **Default (chief of staff)**: groomer and triage should stop treating `needs_input` as stale and may re-ask in ask-block form when it re-blocks.
6. **Optional core follow-up** (separate proposal to hermes-agent, not required): a first-class structured `ask` field on `kanban_block`. The convention is forward compatible, since the parser reads the field first when it exists.

Alternatives rejected: a new kanban column (touches the vendor schema and every bot at once), a model call to extract options (violates decision 2), parsing options out of prose (brittle and presents guesses as decisions).

### D6. Cron health and reports without double-counting (from the chief of staff's note)

Most jobs are diff-gated by a `monitor_script`: an Inbox item exists only when output changed. Therefore:
- **Reports = runs that filed an Inbox item.** No "no changes" rows exist or are synthesized.
- **Health ("last checked", next run) lives in In flight**, read from `jobs.json`, one compact line per bot, expandable per job. It is not repeated in Reports.
- **Failures**: a failed run is a failure event, so its home is In flight (retry pending) then Needs you (retry failed). A run with `last_status` error is therefore excluded from Reports even if it filed an item. This deliberately differs from the round-2 mockup, which showed "ops infra scout · run failed" as a Reports row; that violates one event, one home. Flagged for Mason's review below.
- **Retry classification (assumption A1)**: retry pending = `failure_streak` of 1; retry failed = `failure_streak` of 2 or more. The mockup says the chief of staff is retrying, but today's evidence shows the scheduler re-running the job on its next fire, not a tracked retry card. If default does track retries as cards, replace the rule with that signal; the rule is one tested function.

### D7. UI construction

- SDK UI kit only (`Button`, `Badge`, `StatusDot`, `Kbd`, `SearchField`, `Popover`/`DropdownMenu` for Snooze, `EmptyState`, `Codicon`) with theme variables (`var(--ui-*)`); no hard-coded colors, so light, dark, and custom skins work. Amber = stale only; accent = waiting on you; red = failure.
- Focus vs expanded: focus = 2 px left accent bar + `:focus-visible` ring (keyboard only); expanded = filled `--ui-*` tint background + rotated chevron, no bar.
- Time: one formatter (`Intl.DateTimeFormat`, 12-hour, no leading zero, weekday only when not today) and one duration formatter (m/h/d).
- Undo: the action is queued client-side for 10 s with a visible Undo and sent once; leaving the page flushes it exactly once (or cancels on explicit Undo).
- Snooze/archive/last-visit state is `ctx.storage` only. Because it is client-local, snoozes do not follow Mason between devices (documented limit).

### D8. Stack and deviations from `dev/default-stack` (for early alignment)

Kept: TypeScript strict, Vitest, pnpm, Biome, Zod (validating backend payloads and the ask-block parse result), GitHub Actions CI (install, `biome ci`, `tsc --noEmit`, Vitest, plus pytest for the Python half). 

Deviations, with reason and recommendation (recommend accepting all):

| Default | Deviation | Reason |
|---|---|---|
| TanStack Start/Router, Vite app | None. Plugin renders inside the host's router; esbuild bundles one ESM file | Disk plugins load a single file with an import allowlist |
| SQLite + Drizzle | None | Decision 2: no new database |
| Tailwind | None; SDK UI kit + theme variables | Hard-coded styling breaks skins; Tailwind classes are not available to a plugin |
| Docker-ready / GHCR publish | None | Installed as a plugin folder, not a service. CI builds the plugin artifact instead |
| Better Auth | None | Authenticated by the host's dashboard/Desktop auth gate |
| (added) Python 3 + pytest | Python half for kanban/job-state reads | Needed to read kanban.db and `jobs.json` inside the gateway |

## Risks / Trade-offs

- **R1. Approvals/clarify discovery across profiles.** `approval.pending` takes a `session_id`; there is no verified "all pending across profiles" call. Plan: subscribe to `approval.request`/clarify events and poll `approval.pending` for live sessions from `session.list`. Spike task 1.2 must prove coverage or the item type ships best-effort with a labeled gap.
- **R2. Inline report reply.** `prompt.submit` params for a finished inbox run, and whether the session must be resumed first, are not verified. Fallback is "Open thread →" via `host.openSession`. Spike task 1.3.
- **R3. Cross-profile RPC.** `host.requestProfile` on a profile with no running gateway fails fast with backoff; the page labels it unavailable rather than hanging. Whether all four profiles have routes in the web dashboard (not just Desktop) is unverified.
- **R4. Web dashboard parity.** The SDK describes Desktop; the plugin spec says it runs in the web app via the same renderer. Unverified for plugin loading on the dashboard and for `host.requestProfile` there. Spike task 1.1.
- **R5. Write path for kanban actions.** The core function names for unblock, complete-from-review, and request-changes must be confirmed so the backend delegates rather than reimplements. Task 1.4.
- **R6. Retry semantics (A1)** may not match how the chief of staff retries. Confirm with default before building.
- **R7. Packaging/bundling**: loader allows only three specifiers and has a 10 s module-evaluation deadline; a large bundle must stay small and side-effect free.
- **R8. Snooze and archive are device-local.** Accepted for v1.
- **R9. `capability` blocks.** Decision 5 names `needs_input` only, yet a live card blocked with kind `capability` (honcho restart: Mason must run commands) is also waiting on Mason. Shipped as specified (excluded, counted in waiting-on-cards/time), which under-reports. See the review points.
- **R10. Untyped blocks** (4 live cards) are invisible to Needs you by rule; the "unclassified" total keeps them from being hidden entirely.

## Open points for Mason and the chief of staff to review

1. **Capability blocks (R9)**: include `block_kind=capability` in Needs you? Recommendation: yes, as a "Needs your hands" Decision variant with Open thread only, because the live honcho card proves they are waiting on Mason. Needs a decision since decision 5 lists needs_input only.
2. **Failed runs excluded from Reports (D6)** differs from the mockup row. Recommendation: keep excluded.
3. **Retry rule (A1)**: confirm with default.
4. **Ask-block adoption owner**: who updates the four bots' instructions, and does the Review recommendation line (D5.3) go into the `kanban_request_review` convention.
5. **Stack deviations (D8)**: confirm.
