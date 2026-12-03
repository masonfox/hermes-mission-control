# Tasks

Groups 1 to 6 are built (see `build-report.md`). Group 7 items that need the live Mac mini or a device (7.1, 7.3 live part, 7.4, 7.5, 7.6) are done by dev and stay unchecked here. Each task group ends with a commit.

## 1. Spikes that retire the SDK unknowns (results in `design.md` "Spike results")

- [x] 1.1 S1: unified-package page route + nav entry in the browser Webapp (and phone width), `ctx.rest` reaching the Python half
- [x] 1.2 S2: profile reach: `host.profileRoutes()` / `host.requestProfile()` / `profile` parameter, `inbox.list` per profile
- [x] 1.3 S3: pending approvals/clarify discovery across profiles (R1)
- [x] 1.4 S4: replying into a finished inbox run (R2)
- [x] 1.5 S5: core kanban write path for unblock + comment, accept review, request changes (R5); read-only connection
- [x] 1.6 Record findings in `design.md`; revise specs where a spike contradicted them (done: kanban read-only connection, plugin-host isolation, Webapp vs legacy dashboard, CLI write path, validate warnings)

## 2. Repository and tooling (Hermes unified-package layout; see "Hermes plugin conventions")

- [x] 2.1 `plugin.yaml` (`requires_hermes: ">=0.22.0"`, no tools/hooks), `__init__.py` no-op `register`, `dashboard/manifest.json` (hidden tab, `entry`, `api`), `dashboard/dist/index.js` placeholder
- [x] 2.2 npm project with `package-lock.json`, TypeScript strict, local `sdk.d.ts`, esbuild script with the exact externals (`@hermes/plugin-sdk`, `react`, `react/jsx-runtime`) emitting `desktop/plugin.js` (committed, minified as in meshy), Biome, Node test runner, pytest
- [x] 2.3 GitHub Actions: `npm ci`, `biome ci`, `tsc --noEmit`, Node tests, pytest, bundle-size check, **committed bundle equals fresh build**, `hermes plugins validate . --install-deps` (zero failures, zero warnings), `openspec validate`
- [x] 2.4 README: install (Git URL and `hermes://plugin/install` link), enabling both halves (enable Desktop once per browser/device; Hermes Desktop on a remote backend needs Install from Git with the Desktop target checked), the ask-block format, known limits (default board only; Webapp/Desktop only)

## 3. Pure core (TypeScript, fully unit tested)

- [x] 3.1 Types and hand-written guards for the backend payload, Inbox items, cron job state, and `state.json`
- [x] 3.2 Ask-block parser (limits, fallback, `DECISION:` comment builder) with table-driven tests from `ask-block-convention`
- [x] 3.3 Inclusion classifier (blocked: needs_input, capability, untyped in; dependency, transient, scheduled, non-blocked out; review, approvals/clarify, failures at threshold in) with one test per row, plus an "one event, one home" property test
- [x] 3.4 Failure classification (streak, interval, delivery_failed handling, once schedules), stale (>48 h), ordering
- [x] 3.5 Headline template (busy, singular, healthy, broken-not-on-Mason, offline source) and since-last-visit counts
- [x] 3.6 Time and duration formatters (12-hour, weekday only when not today, no 24-hour output ever)
- [x] 3.7 Totals builder (waiting-on-you equals the Needs-you card count; no "unclassified" figure exists)
- [x] 3.8 English message bundle and `ctx.i18n.register` wiring (`usePluginI18n`)

## 4. Python backend, read paths

- [x] 4.1 `GET /summary`: stdlib `sqlite3` `mode=ro` queries on `<root>/kanban.db`; per-bot counts, active cards, recent done, Needs-you candidates with block event id and reason
- [x] 4.2 Cron health reader for each profile's `jobs.json` under the root home (tolerant, read-only, labeled gaps; no `jobs.json` is "no scheduled jobs"); run interval via `croniter`
- [x] 4.3 `GET /state`: read the state file, treat missing/invalid as empty and label it
- [x] 4.4 Read-only guarantee tests: 0444 database, hash/mtime unchanged, no new files; static check that no GET handler reaches a write call
- [x] 4.5 Fixtures built from sanitized live shapes (blocked needs_input, capability, untyped, dependency, transient, review, scheduled, todo with stale kind)

## 5. Python backend, write paths (allow-list)

- [x] 5.1b `POST /cards/{id}/reply`: comment only via `hermes kanban comment` (no unblock); the reply and the decision are separate calls so a retry after a failed unblock does not repeat the comment (the answer route sends comment then unblock and treats an existing identical `DECISION:` comment as done); verify the comment author shown on the card
- [x] 5.1 `POST /cards/{id}/answer`: stale-event conflict check, `hermes kanban comment` with the `DECISION:` text, `hermes kanban unblock` once (idempotent)
- [x] 5.2 `POST /cards/{id}/review`: accept via `hermes kanban complete`; request changes via `hermes kanban comment` then `hermes kanban reopen-review` (the human path; `request-changes` is the reviewer-run verb and does not apply to a card sitting in review)
- [x] 5.3 `PUT /state`: one allow-listed operation per call (snooze, unsnooze, archive, unarchive, set last-visit), schema-validated, inter-process file lock (separate profile plugin hosts) + re-read + temp-file + fsync + `os.replace`; prune snoozes that expired and entries for cards that are done or gone so the size limit is never reached
- [x] 5.4 Test that unlisted mutating calls fail the suite; test interrupted-write and corrupt-file behavior

## 6. Desktop/web half

- [x] 6.1 Route, nav entry with count badge, page shell, search, bot filter, keyboard model, theme-variable styling, phone layout
- [x] 6.2 Needs you: item types, option buttons (recommended filled), yes/no, Allow/Deny, Accept/Request changes, Failed, reply box, note gating with helper text, Send-on-typed, snooze (server-side), 10-second undo
- [x] 6.3 In flight: bot rows, split totals, waiting-on-you filter link, quiet failure note ("failed <time> · next run <time>"), cron health line and expansion, collapsed-when-healthy
- [x] 6.4 Reports: list, unread bold + dot, open in place, empty reply box with placeholder, continue (`prompt.submit` with a stable `submission_id`, no explicit resume, no `surface`), mark unread, archive and show-archived (server-side)
- [x] 6.5 Refresh: shared query client, ≥15 s polling, event invalidation, labeled-gap rendering when a source is down; approvals discovery per profile via `session.active_list` + `approval.pending`
- [x] 6.6 Focus vs expanded visual treatments verified in light, dark, and one custom skin

## 7. Verification (build-level DONE MEANS)

- [ ] 7.1 Live comparison: page vs hand count from `kanban.db`, `jobs.json`, `inbox.list` at the same moment (recorded)
- [x] 7.2 Six-fix checklist with named tests or recorded visual checks, desktop and phone width
- [ ] 7.3 Zero model calls and read-only proof (counted provider requests; 0444 test on a checkpointed copy or with `immutable=1`, asserting the main database file is unchanged, since WAL readers touch `-shm`)
- [ ] 7.4 End-to-end actions: note + approve, option choice, review accept, approval allow, report reply (on a throwaway cron job), undo cancel, snooze visible on a second device
- [ ] 7.5 Degradation drills: profile gateway down, missing `jobs.json`, corrupt `state.json`, free-text block reason
- [ ] 7.6 Install from the public repo on a clean profile; enable both halves; also a fresh phone browser and Hermes Desktop against a remote backend; no error toast; `hermes plugins validate` zero warnings

## 8. Release

- [ ] 8.1 Tag v0.1.0; README install link (`hermes://plugin/install?repo=masonfox/hermes-mission-control`)
- [ ] 8.2 Archive this OpenSpec change after merge (Mason's call)

## 9. Bot adoption of the ask block: handled by default (not tracked in this repo)

The chief of staff (default profile) owns rolling out the ask-block convention to the bots, per Mason's 2026-12-03 decision. This repository supplies only the parser contract (`specs/ask-block-convention`). For reference, default's rollout covers: the shared instruction snippet for all four bots, the resume rule (read the newest `DECISION:` comment), the `RECOMMEND: accept|changes` first line in review requests, the librarian/ops cron prompts, and the optional `ask` field proposal. Mission Control does not wait for any of it: cards without an ask block render through the fallback.
