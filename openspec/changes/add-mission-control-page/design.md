# Design

## Context

Facts verified in the hermes-agent source on the Mac mini (v0.23.6) and against the live install, not assumed:

- **Desktop plugin SDK** (`website/docs/developer-guide/desktop-plugin-sdk.md`): a page is `ROUTES_AREA` with `data.path` and a `render`; a nav row is `SIDEBAR_NAV_AREA`. A disk plugin is one uncompiled ESM file that may import only `@hermes/plugin-sdk`, `react`, `react/jsx-runtime`. The plugin ships as a unified package: `plugin.yaml`, `dashboard/manifest.json` + `dashboard/plugin_api.py` (FastAPI `router`, mounted at `/api/plugins/<id>/`), and `desktop/plugin.js`. Both halves are opt-in: the desktop half is toggled in Capabilities, the Python half needs `plugins.enabled`. `ctx.rest` is scoped to the plugin's own namespace, `ctx.socket` is a no-op on OAuth remotes, and `host.profileRoutes()` + `host.requestProfile()` reach other profiles' gateways.
- **Which browser surface exists today**: the legacy "Web Dashboard" (`hermes dashboard`, its own unrelated `window.__HERMES_PLUGIN_SDK__` plugin system) no longer runs on this machine. `ai.hermes.dashboard.plist` is disabled and port 9119 is served by the gateway's **Webapp**, the browser version of Hermes Desktop (`hermes webapp --status` reports "Serving at http://127.0.0.1:9119"). The Webapp runs the same renderer as Desktop and loads desktop plugin halves through the server (`hermes_cli/web_routers/desktop_plugins.py`, the "browser bridge" in `apps/desktop/src/lib/browser-desktop-plugins.ts`; the server copies each unified package's `desktop/` half into `<root>/desktop-plugins/<id>/` itself). "Web dashboard" in this document and in the specs therefore means the Webapp; the legacy dashboard SDK is out of scope.
- **Plugin backend isolation**: `hermes plugins validate` reports "Isolation: runs in the plugin host (plugins.isolation: host); dashboard backend API is served through the plugin host (buffered responses)". The backend half is therefore a separate process, not the gateway process. It cannot see gateway in-memory state (pending approvals), it has no websockets (secondary-profile plugin hosts return 501), and `broadcast_plugin_event` does not apply. Anything session-shaped is read from the page through gateway RPC; the backend is for files and the kanban database.
- **Inbox** (`cron/inbox.py`, `gateway/session_inbox.py`): a filed run is its own session, marked `cron_inbox` with job id, name, delivery time, and a 280-character preview, and unread through the session's read watermark. `inbox.list` (`InboxListParams(profile?, limit=50)`) and `inbox.read` are per-profile and accept a `profile` parameter. A message submitted to a finished inbox run is converted once into an interactive chat (`continue_if_inbox`), allowed from the `gui` surface.
- **Kanban** (`hermes_cli/kanban_db.py`): one shared `~/.hermes/kanban.db`. Statuses include running, ready, todo, blocked, review, scheduled, done, archived. A block has a typed `block_kind` (`dependency`, `needs_input`, `capability`, `transient`, or NULL for legacy). The block reason is free text in the `blocked` event payload. **`kanban_db.connect()` has no read-only mode** (only a delegation "fenced" path opens `mode=ro`); a read-only connection must be opened with SQLite directly. Live board at spike time: blocked + needs_input 2, blocked + untyped 4, todo + needs_input 1 (a stale kind), todo + untyped 4, scheduled 2, running 1.
- **Cron job state** (`<profile>/cron/jobs.json`): per job `schedule` (`{kind: cron, expr}`, `{kind: interval, minutes}`, or `{kind: once, run_at}`), `last_run_at`, `last_status`, `last_error`, `last_delivery_error`, `failure_streak`, `next_run_at`, `deliver`, `monitor_script`. A delivery failure sets `last_status = delivery_failed` and leaves `failure_streak` untouched. Live: default (5 jobs), librarian (3), ops (1); the `dev` profile has no `jobs.json`. Diff-gated jobs run an agent and file an Inbox item only when the monitor output changes.
- **Gateway contract** (`tui_gateway/contracts/`): `approval.pending {session_id}` (per live session), `approval.respond`, `clarify.respond`, `prompt.submit`, `session.list`, `session.active_list {profile?}`, `session.resume`, `inbox.list`, `inbox.read`, and the events `approval.request`, `approval.settled`, `approval.cancelled`, `clarify.request`, `clarify.settled`, `cron.changed`.

## Goals / Non-Goals

**Goals:**
- Answer "what needs me, and is everything else moving?" at a glance, in under a minute, in Desktop, the Webapp, and a phone browser.
- Make Needs-you items decision-ready: question, options, recommendation, and a one-click answer that bots can act on unambiguously.
- Keep the page a pure lens: no database of page data, no model calls, every write routed through the same public path the native UI uses. The one plugin-owned artifact is a small state file for snoozes, archives, and last visit.

**Non-Goals:**
- Replacing the native Inbox or the kanban board; changing hermes-agent, the kanban schema, or cron.
- AI-written summaries, push notifications, editing cards beyond the allow-listed actions, multi-user support.
- Showing cron jobs whose delivery is not the Inbox (other delivery targets keep their own channels).
- Rolling the ask-block convention out to the bots (owned by the chief of staff; see D5).

## Decisions

### D1. Decisions already made (recorded, not reopened)

| # | Decision | Where it lands |
|---|---|---|
| 1 | Keep the native Inbox; Reports come from `inbox.list`/`inbox.read` and the continue path | `reports-feed`, `mission-control-data-access` |
| 2 | Read-only aggregation of kanban.db plus each profile's sessions/inbox; no model calls; no copy of page data | `mission-control-data-access` |
| 3 | Headline built from a template | `mission-control-page` (Template headline) |
| 4 | Failures: a quiet In-flight note below the threshold, a Needs-you item at or above it (see D6); one event, one home. Nobody retries a failed run | `in-flight-rollup`, `needs-you-queue` |
| 5 | Needs you = every card `blocked` on a person (needs_input, capability, untyped), review cards, pending approvals/clarify, failed jobs at the threshold; not dependency/transient/scheduled | `needs-you-queue` (Inclusion rule) |
| 6 | Cards shown as "Card title (t_id)", id dim and smaller | `mission-control-page` (Card naming) |

### D1b. Mason's decisions of 2026-12-03 (folded in by this revision)

| # | Decision | Where it lands |
|---|---|---|
| M1 | Needs you includes every card that is `blocked` waiting on a person: block kind needs_input, capability, and NULL (untyped). Excludes dependency and transient. Untyped/free-text items use the fallback (question, reply, Open thread, no buttons). The "unclassified" total is removed (redundant) | `needs-you-queue`, `in-flight-rollup` (Board totals) |
| M2 | Failed runs stay out of Reports (one event, one home) | `reports-feed`, D6 |
| M3 | A failure moves to Needs you when `failure_streak` >= 2, or `failure_streak` >= 1 for a job whose interval is >= 24 h. Otherwise a quiet note on the bot's In-flight row, worded "next run <time>", never "retrying" | `needs-you-queue`, `in-flight-rollup`, D6 |
| M4 | The ask-block convention is adopted; the chief of staff (default) owns rolling it out to the bots. `ask-block-convention` stays as the parser contract. Bot instruction changes leave this repo's tasks | D5, `tasks.md` ("Handled by default") |
| M5 | Follow Hermes plugin conventions completely; Hermes wins over `dev/default-stack` | "Hermes plugin conventions", D8 |
| M6 | Snooze, archive, and last-visit state are stored server-side in one small JSON file under the plugin's data dir, so phone and desktop agree. It is the only plugin-owned state; writes are allow-listed and atomic | D4, D7, `mission-control-data-access` (Plugin state file), R8 |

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

- **Python half** (`dashboard/plugin_api.py`, runs in the plugin host): `GET /summary` returns, in one JSON payload, the kanban-derived data (Needs-you cards, review cards, per-bot counts, board totals, active cards, recently done) and cron job health per profile. Kanban is read through a read-only SQLite connection opened directly with the standard library on `<root>/kanban.db` (see S5: `connect()` cannot be read-only): `file:...?mode=ro` first; on "unable to open database file" (macOS refuses `mode=ro` on an idle WAL database with no `-shm`; `docs/research/kanban-readonly-probe.md`) a normal connection with `PRAGMA query_only=1`; if that fails too (read-only directory), `immutable=1` only when no `-wal` file exists; otherwise a labeled gap. The mode used is reported as `open_mode` in the payload (`dashboard/kanban_read.py`). Each profile's `jobs.json` is a plain read-only file read from the root Hermes home (`get_default_hermes_root()`) so the answer is the same whichever profile is selected. Cron intervals use `croniter` (a Hermes core dependency). Handlers are sync `def` (thread pool).
- **Write routes** are a separate module (`actions.py`), the only code allowed to mutate: `POST /cards/{id}/answer` (decision comment, then unblock), `POST /cards/{id}/review` (accept, or request changes), `PUT /state` (snooze/archive/last-visit). Card writes shell out to the public `hermes kanban` verbs (`comment`, `unblock`, `complete`, `reopen-review`; see S5) after re-checking the card's block event id (conflict if stale). A static test asserts no GET handler can import or reach `actions.py`.
- **Desktop half** (`desktop/plugin.js`): authored as TypeScript/React, bundled by esbuild into one committed ESM file (see "Hermes plugin conventions"). It calls `ctx.rest('/summary')` and, per profile, gateway reads that never attach a viewer: `inbox.list`, `session.active_list`, `approval.pending` (for sessions with status `waiting`), `runtime.describe`, and `session.transcript` for an opened report (see "Carry-in b"). Gateway RPC is used for anything session-shaped; the backend for anything kanban- or file-shaped. Queries go through the shared React Query client at no less than 15 s plus invalidation on `sessions.changed`, `cron.changed`, `approval.*`/`clarify.*` events, and polling alone suffices when sockets are unavailable.
- **Pure core**: classification (inclusion rules, failure threshold, stale), the headline template, the ask-block parser, and time formatting are pure functions with unit tests, shared by the UI and covered by fixtures built from the live shapes above.

### D4. Data sources and read-only guarantees

| Data | Source | Access | Guarantee |
|---|---|---|---|
| Cards, status, block kind, block reason, review, links, events, recent done | `<root>/kanban.db` | stdlib `sqlite3`: `file:...?mode=ro` URI, else `query_only` connection, else `immutable=1` when no `-wal` exists, else a labeled gap (`docs/research/kanban-readonly-probe.md`) | Tests on a 0444 copy, with a live writer (WAL files present) and idle (none), through the `query_only` fallback (writes refused) and `immutable`: queries succeed, main file hash and mtime unchanged; the only new files are SQLite's `-wal`/`-shm` side files (empty `-wal`), which Windows creates even under `mode=ro` (S5 confirmed on the live WAL database) |
| Cron health (last run, status, delivery error, failure streak, schedule, next run) | `<profile>/cron/jobs.json` for each profile under the root home | read-only file read, tolerant JSON parse | Never locks, never rewrites; missing/invalid file becomes a labeled gap; a profile with no `jobs.json` (today: dev) is "no scheduled jobs", not "unavailable" |
| Reports | `inbox.list {profile}` per profile | gateway RPC, read | Same data and read state as the native Inbox |
| Pending approvals/clarify | `session.active_list` per profile; for rows with status `waiting`, `approval.pending {session_id}`; a waiting session with no pending approval is a Clarify item ("Open thread", question text only from a `clarify.request` event when one was received). Never `session.resume` or `session.events.since` (Carry-in b) | gateway RPC/events, read, no attach | Redacted command as supplied by the gateway |
| Which sessions are live | `session.active_list {profile}` | gateway RPC, read | List only |
| Snoozes, archived reports, last-visit time | `<root>/plugin-data/hermes-mission-control/state.json` | backend `GET /state` (read), `PUT /state` (allow-listed write) | Server-side, shared by all devices; schema-validated; atomic replace (temp file in the same directory, fsync, `os.replace`); the only plugin-owned data |

Writes (allow-list, all user-initiated): answer card, reply to card, review accept/request changes, `approval.respond`, `inbox.read`, `prompt.submit`, and `PUT /state`. `clarify.respond` is not used: clarify prompts are answered in the thread ("Open thread"). Nothing else may write, enforced by tests that statically check the backend and record every gateway method the page calls.

### D5. Where recommendation and options come from, and who rolls it out

**Plain-text "ask block" convention in the existing block reason, with graceful fallback.** No schema change, no core change, no model call.

```
ASK: Merge or keep both editions?
OPTIONS: keep-both=Keep both, link as related | merge=Merge editions
RECOMMEND: keep-both
WHY: The Essential Kierkegaard is an anthology containing Fear and Trembling; the editions differ.

(free-text detail for the thread...)
```

Rules (full text in `ask-block-convention`): the leading labeled lines are parsed; `OPTIONS` is absent for a yes/no question (`RECOMMEND: yes|no`); at most four options; anything invalid becomes free text. Mason's answer is written back as a card comment `DECISION: keep-both (Keep both, link as related)` plus any note, then the card is unblocked, so the bot gets a machine-readable answer instead of parsing chat.

**Fallback** for free-text reasons (every existing block reason, including all four live untyped ones): the card still appears; the first sentence is the question; there are no decision buttons and no recommendation; Mason gets reply + Open thread. We never guess options from prose.

**Adoption (decision M4):** the convention is adopted. This repository owns the parser contract (`ask-block-convention`) and nothing else. The chief of staff (default profile) owns rolling it out to the bots, which is no longer in this repo's tasks. Handled by default, for reference: (1) a shared instruction snippet that all four bots load when they block on Mason; (2) the resume rule, reading the newest `DECISION:` comment on respawn without re-asking; (3) a `RECOMMEND: accept|changes` first line in the `kanban_request_review` summary so Review items can show a recommendation; (4) the librarian and ops cron prompts that open cards for Mason; (5) the groomer/triage stop treating needs_input as stale; (6) an optional core proposal for a first-class `ask` field on `kanban_block`, forward compatible because the parser reads such a field first when it exists. Until that lands, every card still renders through the fallback.

Alternatives rejected: a new kanban column (touches the vendor schema and every bot at once), a model call to extract options (violates decision 2), parsing options out of prose (brittle and presents guesses as decisions).

### D6. Cron health and reports without double-counting; the failure rule

Most jobs are diff-gated by a `monitor_script`: an Inbox item exists only when output changed. Therefore:
- **Reports = runs that filed an Inbox item.** No "no changes" rows exist or are synthesized.
- **Health ("last checked", next run) lives in In flight**, read from `jobs.json`, one compact line per bot, expandable per job. It is not repeated in Reports.
- **Failed runs stay out of Reports** (M2, confirmed). A run with a failing `last_status` is excluded from Reports even if it filed an item. This deliberately differs from the round-2 mockup, which showed "ops infra scout · run failed" as a Reports row; that violates one event, one home.
- **The failure rule (M3), one pure function**: let `streak` = `failure_streak`, raised to 1 when `last_status` is `delivery_failed` and `failure_streak` is 0; let `interval` = the schedule's period (`interval` kind: its minutes; `cron` kind: the gap between the two fire times after `last_run_at` (or creation time) via `croniter`, with `now` passed in; `once` kind: treated as 24 h or longer). Needs you when `streak >= 2` or (`streak >= 1` and `interval >= 24 h`); otherwise a quiet note "failed <time> · next run <time>" on the owning bot's row. There is no retry concept: the scheduler runs the job again at its next time, so "retrying" wording is removed everywhere. Live schedules: 7 interval jobs (10 and 240 minutes), 13 cron jobs (daily, weekly, and `0 7-22 * * *` hourly), 3 once jobs; so one daily-job failure surfaces at once while one 10-minute failure stays quiet.

### D7. UI construction

- SDK UI kit only (`Button`, `Badge`, `StatusDot`, `Kbd`, `SearchField`, `Popover`/`DropdownMenu` for Snooze, `EmptyState`, `Codicon`) with theme variables (`var(--ui-*)`); no hard-coded colors, so light, dark, and custom skins work. Amber = stale only; accent = waiting on you; red = failure.
- Strings go through the plugin i18n door (`ctx.i18n.register` with an English bundle, `usePluginI18n` in components) so the UI is translatable and English-first, as the catalog expects.
- Focus vs expanded: focus = 2 px left accent bar + `:focus-visible` ring (keyboard only); expanded = filled `--ui-*` tint background + rotated chevron, no bar.
- Time: one formatter (`Intl.DateTimeFormat`, 12-hour, no leading zero, weekday only when not today) and one duration formatter (m/h/d).
- Undo: the action is queued client-side for 10 s with a visible Undo and sent once; leaving the page flushes it exactly once (or cancels on explicit Undo).
- **Snooze, archive, and last-visit state are server-side** (M6): the page reads them from `GET /state` with the summary and writes them with `PUT /state`. Optimistic UI, rolled back and toasted if the write fails. `ctx.storage` is not used for this state, so phone and desktop agree.

### D8. Stack: Hermes plugin conventions win over `dev/default-stack`

What was found is recorded in "Hermes plugin conventions" below. Summary of the resulting stack:

Kept from `dev/default-stack`: TypeScript strict, GitHub Actions CI, Biome (formatting/lint, not part of any Hermes convention, so no conflict).

Changed because Hermes conventions win:

| Default | Now | Reason |
|---|---|---|
| pnpm | npm with `package-lock.json` | Every TS+esbuild reference plugin (meshy, elevenlabs-music) uses npm and a committed lockfile |
| Vitest | Node's built-in test runner (`node --experimental-strip-types --test`) for the pure TS core, plus pytest for Python | Same reference plugins; the core is pure functions, so no DOM test runner is needed. Component checks are the recorded visual checks in the build-level DONE MEANS |
| Zod validating payloads | Small hand-written type guards | A runtime dependency would be bundled into `plugin.js` and read by catalog reviewers; reference plugins ship no validation library |
| TanStack Start/Router, Vite app | None | Plugin renders inside the host's router; esbuild bundles one ESM file |
| SQLite + Drizzle | None | Decision 2: no database of page data (state file only) |
| Tailwind | None; SDK UI kit and theme variables | Hard-coded styling breaks skins |
| Docker / GHCR publish | None | Installed as a plugin, not a service |
| Better Auth | None | Authenticated by the host's own sign-in |
| (added) Python 3 + pytest | Python half | Reads kanban.db and `jobs.json` |

## Hermes plugin conventions

Researched (2026-12-03) in: `plugin-catalog/` (2,789 entries) and `website/docs/developer-guide/plugins/{index,catalog-submission,public-api}.md` and `desktop-plugin-sdk.md` in the hermes-agent checkout on the Mac mini; the NousResearch/hermes-official-plugins repository (the catalog's official tier: 26 entries, all from this repository); NousResearch/hermes-example-plugins; and NousResearch/hermes-labs-plugins (none of its plugins ships a desktop half, so it is not a reference for this). Reference plugins used, with what was copied from each:

| Reference | What it shows |
|---|---|
| `hermes-official-plugins/elevenlabs-music` | Unified package with a built desktop half: `plugin.yaml`, `__init__.py`, `dashboard/{manifest.json,dist/index.js,plugin_api.py}`, `desktop/plugin.js` (built), `src/*.tsx`, `sdk.d.ts`, `package.json` + `package-lock.json`, `tsconfig.json`, `tests/`, `LICENSE`, `README.md`. Its `dashboard/dist/index.js` is a placeholder that registers an empty page "because the dashboard still loads the entry" |
| `hermes-official-plugins/meshy` | Same layout; the build script is `esbuild src/plugin.tsx --bundle --format=esm --platform=browser --jsx=automatic --minify --legal-comments=none --external:@hermes/plugin-sdk --external:react --external:react/jsx-runtime --outfile=desktop/plugin.js`; `typecheck` is `tsc --noEmit` with strict mode and a local `sdk.d.ts` mapped through `paths`; tests are `node --experimental-strip-types --test` |
| `hermes-official-plugins/memory-wiki` and `hermes-security` | A UI-only unified package whose desktop half registers a page and nav row and shares the backend router at `/api/plugins/<id>/`; `plugin.yaml` carries `requires_hermes`, `tags`, empty `provides_tools`/`provides_hooks`, with a comment explaining that `register()` intentionally registers nothing |
| `hermes-official-plugins/accent-picker` | The plain-JS end of the spectrum: a small desktop-only plugin, hand-written `plugin.js` (about 11 KB) with a `package.json` |

Conventions adopted, each checked against these:

1. **Layout**: unified package at the repository root (repository = plugin, installable by `hermes plugins install masonfox/hermes-mission-control` and the `hermes://plugin/install?repo=...` link): `plugin.yaml`; `__init__.py` with a no-op `register(ctx)`; `dashboard/manifest.json` with `name`, `label`, `icon`, `version`, `tab: {path: "/hermes-mission-control", hidden: true}`, `entry: "dist/index.js"`, `api: "plugin_api.py"`; `dashboard/dist/index.js` (placeholder); `dashboard/plugin_api.py`; `desktop/plugin.js` (built output, committed); `src/` (TypeScript/React); `sdk.d.ts`; `package.json` + `package-lock.json`; `tsconfig.json`; `tests/`; `LICENSE`; `README.md`.
2. **Manifest**: `plugin.yaml` with `name`, `version`, `description`, `requires_hermes: ">=0.22.0"` (SemVer floor, never a CalVer date), `tags`, `provides_tools: []`, `provides_hooks: []`, no tools or hooks registered, so the capability probe passes. The hidden dashboard tab exists only to mount the backend, exactly like elevenlabs-music and meshy.
3. **Validation**: `hermes plugins validate . --install-deps` must print zero failures and zero warnings; CI runs it. Spike S1 found the warnings a naive backend triggers: importing `hermes_cli.kanban_db` raises "private core import (catalog rule 9)"; `window.hermesDesktop` raises a desktop-surface warning. A trial package that used only `sqlite3`, `subprocess` (public `hermes kanban` verbs), `croniter`, `hermes_constants`, and `plugins.plugin_storage` validated with no warnings. Therefore: no `hermes_cli.*` imports in the backend; no raw bridge in the frontend.
4. **Build step**: TypeScript + esbuild is the established convention for any non-trivial desktop half (meshy, elevenlabs-music); plain-JS `plugin.js` is the convention only for small ones (accent-picker, memory-wiki). Mission Control is a full page with a pure core and many components, so it follows meshy: TypeScript strict, esbuild with the exact externals above, and the **built `desktop/plugin.js` committed**, because the catalog pins a commit and installs never build. `--minify` is kept, exactly as in meshy (catalog rule 17 requires readable source in the repository, which `src/` is; it does not forbid a minified build artifact); CI fails if the committed bundle differs from a fresh build.
5. **State**: runtime state never lives in the plugin directory (update/remove deletes it). The sanctioned place is the per-plugin data root `<hermes home>/plugin-data/<name>/` (`plugins.plugin_storage.plugin_data_dir`). Because Mission Control is one cross-profile page and `plugin_data_dir` follows the active profile, the backend uses the same layout pinned to the root home, so state does not fork when Mason switches profile (see D4 and R8).
6. **i18n**: the plugin registers an English bundle with `ctx.i18n.register` and reads strings through `usePluginI18n(id)`; the catalog is "English-first".
7. **Theming**: SDK UI kit and `var(--ui-*)` theme variables only; never hard-coded colors; no injected styles; `ctx.setInterval`/`ctx.addEventListener` rather than bare globals.
8. **SDK surface only**: no `eval`, no `import()` outside the SDK/React, no DOM reach-in (`data-slot` queries), no raw `window.hermesDesktop`. Opt-in by default (`defaultEnabled: false`) with the Python half gated by `plugins.enabled`.
9. **Distribution**: public repository; a catalog entry (`plugin-catalog/hermes-mission-control.yaml` in hermes-agent) is optional and is not part of this change (human-merged PR with a pinned SHA, rule 1); installable meanwhile by Git URL.

## Spike results

Run on the live Hermes on the Mac mini on 2026-12-03 with a throwaway unified package `mc-spike` (installed to `~/.hermes/plugins/mc-spike`, enabled with one `plugins.enabled` line, hot-mounted by the gateway with no restart, and removed afterwards; every config change and its revert is listed in `decision.md`). Evidence is quoted from tool output; where a result depends on an authenticated browser session it is marked and the evidence source is named.

| # | Result | Evidence | Impact on the plan |
|---|---|---|---|
| S1 | **PASS** (Webapp, wide and phone); **Desktop against a remote backend needs a separate install** | Unified package `mc-spike` (ROUTES_AREA page + SIDEBAR_NAV_AREA row + Python `plugin_api.py`) hot-mounted with no restart. Wide report `wide-mx7m3xq0` (Chrome, 1718x1270, `http://masons-mac-mini.local:9119/#/mc-spike`) and phone report `narrow-mx7ndv73` (iPhone Safari, 440 px, `narrow: true`, via the Tailscale IP) both show the page rendered and `ctx.rest` ping/probe `ok: true` (31 ms / 26 ms on the phone) against the Python half, which reported `pid 16435` and `hermes_home /Users/masonfox/.hermes`. In Hermes Desktop the nav item did not appear: Capabilities shows "unavailable (remote backend)", documented in `desktop-plugin-sdk.md` (remote-backend section): a unified package's desktop half is auto-copied only for a local backend. | Plan stands. The first attempt looked like a mobile failure; the cause was that the **Desktop-half enable switch is per browser/device** and starts Off in each new browser. README (task 2.4) and build check 7.6 must say: enable the Desktop half once per browser/device; for Hermes Desktop on a remote backend use Install from Git with the Desktop target checked (or the install link). Distribution is the public repo plus the install link. Do not work around the copy mechanism. |
| S2 | **PASS** | Both reports: `host.profileRoutes()` returned 4 routes (`default`, `dev`, `librarian`, `ops`, all `mode: local`); `profiles.list` returned the same four; `inbox.list` and `session.list` returned `ok: true` per route (14 ms for default) and also through the `profile` request parameter (`viaParam`). The backend also reads each profile home directly (`jobs.json` present: default 5 jobs, librarian 3, ops 1; `dev` has none), with `failure_streak` and `schedule` fields present, which decision 3 needs. | None. `host.requestProfile` plus direct backend reads cover all four profiles. A profile with no running gateway still fails fast (R3). |
| S3 | **PASS for approvals; PARTIAL for clarify** | `session.active_list` per profile returned the live sessions (4 on default: tui, desktop, cron, gui). `approval.pending {session_id}` answered `{"approvals": []}` for each in 9 to 22 ms and `not_found` for an unknown id. Contracts (`tui_gateway/contracts`): `session.resume` returns a snapshot with `pending_approval` and `open_requests`, and clarify prompts arrive as `clarify.request` events; there is no "list all pending clarify" method. No real pending approval existed during the test, so a non-empty reply was not exercised. | R1 as revised: poll `active_list`, `approval.pending` and `session.resume` (`omit_messages`, `open_requests`) per active session; events give immediacy. Build task 7.4 exercises a real approval. |
| S4 | **PARTIAL** (path confirmed by source and a live error probe; no real turn sent) | `prompt.submit` exists and answers `not_found` for an unknown session (live). Contract: `PromptSubmitParams {session_id, text, ...}`; busy sessions queue or steer instead of refusing. `session.resume {session_id: <stored id>, omit_messages: true}` attaches to a stored session. Sending a real reply would run a real model turn on a real bot, so it was not done in the spike. | R2 unchanged: resume then submit, with "Open thread" as the fallback. Live proof stays in build task 7.4 on a throwaway cron job. |
| S5 | **PASS** | The kanban database opens read-only (`sqlite3 mode=ro`; file mtime and size unchanged on the live WAL db). Note (build, carry-in a): `mode=ro` passed here because the live database had a writer; a later probe (`docs/research/kanban-readonly-probe.md`) found macOS refuses `mode=ro` on an *idle* WAL database (no `-shm`), so the reader falls back to `query_only`, then `immutable` when no `-wal` exists (D3, D4). Write verbs are the public `hermes kanban` CLI: `comment`, `unblock`, `complete`, `reopen-review` (request changes). `hermes_cli.kanban_db` is not imported because `hermes plugins validate` flags it as a private core import (catalog rule 9). | Backend writes go through the CLI, not core imports (convention 3). |

Cleanup of the spike plugin and config is recorded in `decision.md`.

## Risks / Trade-offs

- **R1. Approvals/clarify discovery across profiles.** There is no single "all pending" call, and `session.resume` cannot be polled (it attaches; Carry-in b). Plan: `session.active_list {profile}` for each profile; for `waiting` rows, `approval.pending {session_id}`; a waiting row without approvals is a Clarify item answered through "Open thread". Events (`approval.request`, `clarify.request`) reach the page only for sessions the connection is already attached to, so they are an accelerator, not the discovery path.
- **R2. Inline report reply.** `prompt.submit {session_id, text, submission_id}` with a stable `submission_id` and no `surface` (only `hud`/`voice-live` are accepted; the `gui` identity comes from the Desktop/Webapp connection itself). The Desktop client attaches the session automatically for a submit, which is a user-initiated attach; the first reply converts the run into an interactive chat (`continue_if_inbox`). Reply is disabled while `InboxItem.running`. Live end-to-end proof belongs to build task 7.4 on a throwaway job. Fallback is "Open thread →" via `host.openSession`. See S4.
- **R3. Cross-profile RPC.** `host.requestProfile` on a profile with no running gateway fails fast with backoff; the page labels it unavailable rather than hanging. See S2.
- **R4. Surface parity.** Open assumption: the Webapp (wide and phone) is proven; Hermes Desktop against a remote backend needs the Install from Git path, whose `ctx.rest` reach to the remote Python half has not been exercised. Build task 7.6 tests it.
- **R5. Write path for kanban actions.** Resolved: the public `hermes kanban` verbs (S5).
- **R6. Failure rule.** Resolved by decision M3; the rule is one pure function (D6). Residual: `once` schedules are treated as 24 hours or longer (a one-off failure is never rerun) and delivery failures count as a streak of 1; both are assumptions logged in `decision.md`.
- **R7. Packaging/bundling**: the loader allows only three specifiers and has a 10 s module-evaluation deadline; the bundle must stay small and side-effect free. Committed bundle is verified against a fresh build in CI.
- **R8. Snooze, archive, and last-visit state live server-side** (M6): one JSON file, schema-validated, atomically replaced, in the root home's `plugin-data/hermes-mission-control/`. Risks: a concurrent write from two devices (last write wins on the whole file is unacceptable for lists, so `PUT /state` is a merge of one allow-listed operation under an inter-process file lock (profile plugin hosts are separate processes) that re-reads before writing, with pruning of expired snoozes and finished cards); a corrupt file (treated as empty and labeled); the file is plugin-owned data and survives `hermes plugins update`/`remove` by design.
- **R9. `capability` blocks**: resolved by M1; they are Decision items in the fallback form (no live capability-blocked card right now, the honcho card has since been resolved).
- **R10. Untyped blocks** (4 live cards): resolved by M1; they are in Needs you in the fallback form, so the live page will open with six Decision items, four of them fallback cards. The chief of staff's ask-block rollout is what turns them into buttons.
- **R11. Plugin-host isolation**: the backend is a separate process with buffered responses; no websockets, no gateway in-memory access. The design already keeps session-shaped reads on the page; the cost is that backend `GET /summary` is request/response only, which the polling design already assumes.
- **R12. Subprocess writes**: card actions spawn `hermes kanban ...` (tens of milliseconds each, user-initiated, at most one per click after a 10 s undo window); failure surfaces as a conflict/error toast and nothing is written twice because the stale-event check runs first.
- **R13. Multiple kanban boards**: only the default board is read in v1 (`<root>/kanban.db`); boards created later are not shown. Labeled in the README.

## Open points

None blocking. Resolved by Mason's 2026-12-03 decisions: capability blocks (M1), failed runs in Reports (M2), the retry rule (M3), the ask-block owner (M4), the stack (M5). Items for the build log: the `once`-schedule and delivery-failure assumptions (R6), and the optional catalog entry (convention 9).

## Revisions from the joint review (2026-12-03)

Orca's independent review of bfce721 returned `revise` with five blocking findings. All five are fixed in this revision, together with the cheap non-blocking ones; the rest are recorded here as build rules.

- **Reply without deciding**: a comment-only write (`POST /cards/{id}/reply`) is allow-listed and added to tasks (5.1b). The card stays blocked; "Open thread" opens the card's most recent run session.
- **Read contract** (superseded by Carry-in b below): the joint review allowed `session.resume` with `omit_messages` as a snapshot read; the build found it attaches a viewer, so reads now use `session.active_list`, `approval.pending` and `session.transcript` only.
- **Inclusion rule** no longer excludes review cards; **ask-block spec** states parser requirements only (bot rollout stays with the chief of staff); `decision.md` is committed with this revision.
- **Failed runs and Reports (one event, one home)**: a failed run is matched by job id and delivery time against the job's `last_run_at` with a failed `last_status`; older failed runs are identified by their job's failure history. Build tests 3.3 and 6.4 cover it.
- **Delivery failures** count as a streak of one and so stay a quiet note on a frequent job; repeated delivery failure on such a job is a known gap, logged with R6, not escalated.
- **Totals**: after decision 1 the "waiting on you" total is the Needs-you count (snoozed items excluded and shown separately); "waiting on cards/time" excludes scheduled waits, which have their own figure. Spec examples are corrected in the build's first test pass.
- **Mobile sizing/wording** nits (counts shown "at most twice", Busy and Healthy headline edge cases) are fixed in the build with the headline template (task 3.5).

## Build decisions (2026-12-03, Stage 2)

### Carry-in a: kanban read-only open

`mode=ro` fails with "unable to open database file" on macOS when the WAL database is idle (no `-wal`/`-shm`), reproduced on the Mac mini in `/tmp` (`docs/research/kanban-readonly-probe.md`). The reader (`dashboard/kanban_read.py`) tries `mode=ro`, then a normal connection with `PRAGMA query_only=1`, then `immutable=1` only when no `-wal` exists, else a labeled gap, and reports `open_mode`. Tests (`tests/py/test_readonly.py`) cover a live writer (WAL present), the idle state (WAL absent), a 0444 file, the forced `query_only` fallback (writes refused), and `immutable` in a read-only directory (POSIX only); the main database file's hash and mtime are unchanged in every case. The `query_only` connection is opened `mode=rw` (it never creates a missing file), only when no `-wal` holds frames (as the last connection to close it would otherwise checkpoint them into the main file; a non-empty `-wal` goes to the gap rule), with `SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE` and `wal_autocheckpoint=0` set before any read; where the `sqlite3` binding lacks `Connection.setconfig`/`SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE` (Python 3.11) the fallback is never opened (fail closed): in a writable directory that is a labeled gap (`immutable` bypasses WAL and locking, so a writer starting after the `-wal` check could commit rows it would never see), and only in a read-only directory does the `immutable`-when-no-`-wal` rule apply, else the gap. Tests cover the refusal on committed WAL frames, a missing file, and the missing checkpoint control in a writable and a read-only directory.

### Carry-in b: `session.resume {omit_messages}` is not a side-effect-free read

Verdict, from source (`docs/research/gateway-contracts.md`, Part B, with file:line citations): **it has side effects**. It attaches the caller as a viewer (`gateway/session_authority.py:399,410`), which makes a finished run appear live in `session.active_list` and live `session.list` for every client (`session_local_close.py:23`), cancels pending closes and deletes the persisted close record (`session_authority.py:401,403,423`), changes clarify behaviour for automation turns (`gateway/session_local.py:115-140`), fires `on_session_open` on a fresh attach, and may commit a policy generation on first attach of a gui session. It does not change `last_read_at`, start a turn, or change model/provider/approval policy. Through the Desktop client the attachment is never detached (no `session.detach` call; detaching would also detach the user's own pane), and any prompt in the snapshot is delivered to the Desktop's own prompt UI. `session.events.since` is non-subscribing but marks reconnect cursors on the user's shared connection, so it is not used either.

Live evidence (read-only probe of the local gateway, `scripts/gateway-probe.mjs`, results in `docs/research/gateway-contracts.md` "Live probe"): `runtime.describe` lists `session-transcript-v1`; `session.transcript` on a stored session returned its rows and the session was absent from `session.active_list` before and after, so the transcript read did not attach. `session.resume` was deliberately not probed live, because doing so would cause the side effects above on a real session.

Resulting design (specs updated: `mission-control-data-access` "Permitted read sources" with the "Clarify polling" and "Reads never attach" scenarios, "Report full text"; `reports-feed` "Open in place"; R1, R2, D3, D4): approvals come from `session.active_list` + `approval.pending`; a waiting session with no approval is a Clarify item answered through "Open thread" (the question text appears only when a `clarify.request` event was received for an attached session), so `clarify.respond` is not used; a report's full text comes from `session.transcript` when the capability exists, else the preview + "Open thread". Known gap (README): a clarify prompt shows "waiting for your answer" without its question unless this window already received the event.

### Known limits accepted by dev (2026-12-03, after review round 3)

- **Check-then-write race on card actions.** `dashboard/actions.py` checks the card is still `blocked` on the expected event (`_check`, else 409 "stale") and then spawns `hermes kanban`. A change by another device or bot between the check and the CLI write (milliseconds; every write is user-initiated after the 10 s undo hold) is not detected. The event re-check stays and core is not touched; a core `--expect-event` (compare-and-set) verb is a follow-up for hermes-agent. Accepted, documented limit (README "Known limits"). R12's "nothing is written twice" still holds for this plugin's own sends.
- **Missing vs unreadable `jobs.json`.** A missing file (`stat` reports it absent) is `no_jobs`: "no scheduled jobs", healthy. A file that exists but cannot be reached, read or parsed (permission denied on it or its directory, a directory in its place, bad JSON, an unknown shape, oversize) is `unreadable`: "job state unavailable", a jobs gap, so the headline never claims healthy. `dashboard/cron_read.py` uses one `stat` instead of `Path.exists()`, which on POSIX reports a permission error as "absent". Spec scenarios "Missing job file" and "Unreadable job file" in `mission-control-data-access`.
- **Same profile and session ID on two connections.** Reports, approval/clarify keys, the focus/archive key and the optimistic unread update are keyed by profile and session ID, not connection. Two connections exposing an identically named profile with the same session ID collapse into one row (actions still go through each row's carried route). Today there is one backend with four distinct profiles, so this does not arise; no key-format change or migration. Accepted, documented limit (README).

### Other build decisions

- **Nav count badge**: the SDK's `SidebarNavContribution` has no badge field (`apps/desktop/src/app/routes.ts:135-143`: `codicon`, `label`, `path`, `tier`). The count is shown by re-registering the nav row with the label "Mission Control · N" (plain label at zero), refreshed in the background while the page is closed.
- **Comment author**: card comments are written with `--author mason` (the CLI default would record the profile name `default`); verified on a temp board with `hermes kanban show --json`.
- **Failure rule detail**: any failing last status (`error` or `delivery_failed`) with a stored streak of 0 counts as a streak of 1, so a failed last run is never shown as healthy; a non-failing last status clears the note. Failing statuses are `error` and `delivery_failed` only.
- **Failed runs in Reports**: an Inbox item is excluded when its job's last status is failing and `delivered_at` is within 120 s of the job's `last_run_at`. Older failed runs cannot be identified from `jobs.json` (it keeps only the last status) and stay in Reports; known gap.
- **Ask-block parsing**: the labeled block is the run of leading `Label: value` lines up to a blank or unlabeled line; first occurrence of a label wins; option keys `^[a-z0-9]+(-[a-z0-9]+)*$`, unique; fewer than 2 valid options or more than 4 falls back to the question with reply only; caps truncate with "…"; a `RECOMMEND` that is not an option key gives "recommendation unclear"; the free-text question is the first sentence, never past the first line break. Review summaries may start with `RECOMMEND: accept|changes`.
- **Headline wording**: busy adds "Everything else is moving." only with no quiet failures or gaps; the waiting-on clause names the bot with the most items when it has two or more and no tie; healthy adds "N cards finished since <time>" only with a last visit and at least one card; one quiet failure reads "<bot> <job> has failed once|twice|<n> times", several read "<n> jobs have failed"; any unreachable source replaces "Nothing needs you" with "Can't reach <sources>…".
- **Ordering**: decision, approval, clarify, review, failed; within a type stale (strictly over 48 h) first, then oldest first.
- **Time**: same day "7:02 AM"; within six days "Sun 6:00 PM"; older "Nov 28 6:00 PM"; durations floor at "1m".
