# Tasks

Nothing below is started. Apply happens only after Mason and the chief of staff review this proposal. Each task group ends with a commit.

## 1. Spikes that retire the SDK unknowns (do first)

- [ ] 1.1 Create a throwaway "hello" unified package; confirm the page route and nav entry load in Hermes Desktop and in the web dashboard, and that `host.profileRoutes()` lists default, ops, dev, and librarian in both (R3, R4)
- [ ] 1.2 Prove pending approvals/clarify discovery across profiles via `session.list` + `approval.pending` + events; record coverage and gaps (R1)
- [ ] 1.3 Prove continuing a finished inbox run inline via `prompt.submit` (and whether a session resume is needed first) from the plugin; else commit to "Open thread" fallback (R2)
- [ ] 1.4 Confirm the core kanban function names for unblock, add comment, complete-from-review, and request-changes that the Kanban plugin's routes use (R5)
- [ ] 1.5 Confirm retry semantics with the default bot and decide the retry rule (A1, R6)
- [ ] 1.6 Record findings in `design.md`; revise specs where a spike contradicts them

## 2. Repository and tooling

- [ ] 2.1 pnpm workspace with TypeScript strict, Biome, Vitest, esbuild bundle to a single `desktop/plugin.js` with externals `@hermes/plugin-sdk`, `react`, `react/jsx-runtime`
- [ ] 2.2 Python package layout: `plugin.yaml`, `dashboard/manifest.json`, `dashboard/plugin_api.py`, pytest
- [ ] 2.3 GitHub Actions: pnpm install, `biome ci`, `tsc --noEmit`, Vitest, pytest, bundle-size check, `openspec validate`
- [ ] 2.4 README: install, enabling both halves, limits

## 3. Pure core (TypeScript, fully unit tested)

- [ ] 3.1 Types and Zod schemas for the backend payload, Inbox items, and cron job state
- [ ] 3.2 Ask-block parser (limits, fallback, `DECISION:` comment builder) with table-driven tests from `ask-block-convention`
- [ ] 3.3 Inclusion classifier (needs_input, review, approvals/clarify, failed-after-retry; dependency/time/untyped out) with one test per row, plus "one event, one home" property test
- [ ] 3.4 Retry classification, stale (>48 h), ordering
- [ ] 3.5 Headline template (busy, singular, healthy, broken-not-on-Mason, offline source) and since-last-visit counts
- [ ] 3.6 Time and duration formatters (12-hour, weekday only when not today, no 24-hour output ever)
- [ ] 3.7 Totals builder (waiting-on-you equals Needs-you card count; unclassified only when present)

## 4. Python backend, read paths

- [ ] 4.1 `GET /summary`: read-only kanban queries via `connect()` in `mode=ro`; per-bot counts, active cards, recent done, Needs-you candidates with block event id and reason
- [ ] 4.2 Cron health reader for each profile's `jobs.json` (tolerant, read-only, labeled gaps)
- [ ] 4.3 Read-only guarantee tests: 0444 database, hash/mtime unchanged, no new files; static check that no GET handler reaches a write call
- [ ] 4.4 Fixtures built from sanitized live shapes (blocked needs_input, untyped, dependency, review, scheduled)

## 5. Python backend, write paths (allow-list)

- [ ] 5.1 `POST /cards/{id}/answer`: stale-event conflict check, `DECISION:` comment, unblock once (idempotent)
- [ ] 5.2 `POST /cards/{id}/review`: accept or request changes via the core functions confirmed in 1.4
- [ ] 5.3 Test that unlisted mutating calls fail the suite

## 6. Desktop/web half

- [ ] 6.1 Route, nav entry with count badge, page shell, search, bot filter, keyboard model, theme-variable styling, phone layout
- [ ] 6.2 Needs you: item types, option buttons (recommended filled), yes/no, Allow/Deny, Accept/Request changes, Failed, reply box, note gating with helper text, Send-on-typed, snooze, 10-second undo
- [ ] 6.3 In flight: bot rows, split totals, waiting-on-you filter link, quiet failure note, cron health line and expansion, collapsed-when-healthy
- [ ] 6.4 Reports: list, unread bold + dot, open in place, empty reply box with placeholder, continue, mark unread, archive and show-archived
- [ ] 6.5 Refresh: shared query client, ≥15 s polling, event invalidation, labeled-gap rendering when a source is down
- [ ] 6.6 Focus vs expanded visual treatments verified in light, dark, and one custom skin

## 7. Verification (build-level DONE MEANS)

- [ ] 7.1 Live comparison: page vs hand count from `kanban.db`, `jobs.json`, `inbox.list` at the same moment (recorded)
- [ ] 7.2 Six-fix checklist with named tests or recorded visual checks, desktop and phone width
- [ ] 7.3 Zero model calls and read-only proof (counted provider requests; 0444 test)
- [ ] 7.4 End-to-end actions: note + approve, option choice, review accept, approval allow, report reply, undo cancel
- [ ] 7.5 Degradation drills: profile gateway down, missing `jobs.json`, free-text block reason
- [ ] 7.6 Install from the public repo on a clean profile; enable both halves; no error toast

## 8. Release

- [ ] 8.1 Tag v0.1.0; README install link (`hermes://plugin/install?repo=masonfox/hermes-mission-control`)
- [ ] 8.2 Archive this OpenSpec change after merge (Mason's call)

## 9. Bot adoption of the ask block (separate from rendering; needs the owners' agreement)

- [ ] 9.1 Write the shared instruction snippet and decide where each bot loads it
- [ ] 9.2 Add the resume rule (read newest `DECISION:` comment)
- [ ] 9.3 Add the `RECOMMEND: accept|changes` first line to the review-request convention
- [ ] 9.4 Update librarian/ops cron prompts that open cards for Mason to emit the ask block
- [ ] 9.5 Optional: draft a hermes-agent proposal for a first-class `ask` field on `kanban_block`
