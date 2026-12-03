# Proposal

## Why

Mason runs four Hermes bots (default = chief of staff, ops, dev, librarian) that share a kanban board and run scheduled jobs. The signal he needs is scattered: cards blocked on him sit on the board, cron reports land in a per-profile Inbox, approvals and clarify prompts sit inside individual chats, and failures are only visible in job state. There is no single place that answers: **"What needs me, and is everything else moving?"** He opens Hermes a few times a day, often for under a minute, as the director rather than the operator.

Design is done (round 2, single-column "Triage queue" direction, see `docs/design/`). This change specifies the plugin that implements it, so Mason and the chief of staff can review the behavior, data sources, and write paths before any code exists.

## What Changes

Add **Mission Control**, a Hermes plugin delivered as one package (Python backend half + desktop/web half), shown as a full page with a sidebar nav entry in both the browser Webapp (the browser version of Hermes Desktop, which is what serves the web UI today) and Hermes Desktop. The page is a single column:

1. **Headline**: one sentence built from a template (never AI-generated), plus a "Since you were here" line, search, and an "All bots" filter.
2. **Needs you**: decision-ready items waiting on Mason. Every kanban card that is `blocked` waiting on a person (block kind `needs_input`, `capability`, or untyped/legacy), cards in `review`, pending approvals/clarify prompts, and failed scheduled jobs that reach the failure threshold (streak of two or more, or a streak of one for a daily-or-slower job). Cards waiting on another card (`dependency`), a transient condition (`transient`), or time never appear.
3. **In flight**: one row per bot (default, ops, dev, librarian) with counts, active cards, cron health, and a quiet "failed <time> · next run <time>" note for failures below the threshold. Board totals sit in the header, split so they never contradict "Nothing needs you".
4. **Reports**: cron output from the native Inbox (`inbox.list` / `inbox.read` and the continue-a-finished-run path). Opening one lets Mason continue the conversation with the bot that wrote it.

Decided before this proposal (recorded in `design.md`, not reopened): keep the native Inbox, read-only aggregation with no new database of page data and no model calls, template headline, one event / one home, and "Card title (t_id)" naming. Six fixes to the round-2 mockups are folded in as requirements (either/or option buttons, non-contradictory totals, empty reply box, gated "Approve with note", distinct focus vs expanded treatment, one time format).

Mason's decisions of 2026-12-03 are folded in (design D1b): Needs you covers every card blocked on a person including untyped ones (so the "unclassified" total is gone); failed runs stay out of Reports; the failure threshold is a streak of two or more, or one for a daily-or-slower job, and there is no "retrying" because nobody retries; the ask-block convention is adopted, with its rollout to the bots owned by the chief of staff; the plugin follows Hermes plugin conventions completely (unified package, TypeScript built with esbuild into a committed `desktop/plugin.js`, zero validation warnings, i18n, theme variables); and snoozes, archives, and last-visit time are stored server-side in one small state file so phone and desktop agree.

Also proposed: a lightweight **ask-block convention** so a blocked card can carry a structured question, options, and recommendation, with a safe fallback for today's free-text reasons. This repository owns only the parser contract; bot adoption is handled by the chief of staff.

Out of scope: rebuilding the Inbox or kanban board, a database of page data, AI-written summaries, push notifications, editing cards beyond the actions listed, rolling the ask-block convention out to the bots, and any change to the hermes-agent core.

## Capabilities

### New Capabilities
- `mission-control-page`: the page shell. Route and nav entry, headline template, since-last-visit line, search and bot filter, keyboard model, focus vs expanded states, one time format, phone layout, card naming, and theming rules.
- `needs-you-queue`: which items qualify, how each type is presented and actioned, option buttons, notes, snooze, stale marking, the 10-second undo, and the failed item at the failure threshold.
- `in-flight-rollup`: per-bot rows, board totals (split), cron health from job state, the quiet failure note, and the filter links into Needs you.
- `reports-feed`: Inbox-backed report list, unread treatment, open-in-place, inline reply that continues the run, mark read/archive, and what Reports never shows.
- `mission-control-data-access`: data sources, gateway RPCs and backend routes, the read-only guarantees, the allow-listed write paths, refresh behavior, and failure handling when a source is unavailable.
- `ask-block-convention`: the structured block-reason format, its parser contract, the fallback for free-text reasons, and the decision record written back to the card.

### Modified Capabilities
<!-- None. This is a new repository; there are no existing specs. -->

## Impact

- **New repo** `masonfox/hermes-mission-control` (public). Hermes unified package installed into `~/.hermes/plugins/hermes-mission-control/`: `plugin.yaml`, `dashboard/manifest.json`, a Python half (`dashboard/plugin_api.py`, runs in the plugin host) and a desktop half (`desktop/plugin.js`, built from TypeScript with esbuild and committed, because disk plugins may only import the SDK and React), exactly as the official meshy and elevenlabs-music plugins are built.
- **Reads**: shared `<root>/kanban.db` through a SQLite read-only connection, each profile's `cron/jobs.json`, and per-profile gateway reads that never attach (`inbox.list`, `session.active_list`, `approval.pending`, `runtime.describe`, `session.transcript` for an opened report).
- **Writes (allow-listed)**: card comment + unblock, review accept / reopen for changes (public `hermes kanban` verbs), `approval.respond`, `inbox.read`, `prompt.submit` for report replies, and one plugin-owned artifact: `<root>/plugin-data/hermes-mission-control/state.json` holding snoozes, archived reports, and last-visit time (server-side so every device agrees; schema-validated, atomically replaced).
- **Bots** (default, ops, dev, librarian): the chief of staff (default) owns rolling the ask-block format out. Until it lands, items still appear with a graceful fallback; nothing here depends on it.
- **No change** to hermes-agent source, the kanban schema, the cron system, or the native Inbox.
- **Stack**: Hermes conventions win over `dev/default-stack` (npm and Node's test runner instead of pnpm and Vitest, no Zod, no app framework, database, ORM, Tailwind, Docker, or auth). Listed in `design.md` ("Hermes plugin conventions", D8).

## Build-level DONE MEANS

The change is done when all of the following are demonstrated with evidence, not asserted:

1. **Installs clean**: the package installs via `hermes plugins` from the public repo, `hermes plugins validate . --install-deps` reports zero failures and zero warnings, the desktop half loads with no error toast after the user enables it, and `ctx.rest` calls return 200 with the backend enabled in `plugins.enabled`.
2. **Page works in both hosts**: the Mission Control nav entry opens the page in Hermes Desktop and in the browser Webapp, with identical content; the phone-width layout is usable in a mobile browser; snoozes and archives made on one device show on the other.
3. **Four sections against live data**: with the real board and four profiles, Needs you, In flight, Reports, and the headline match a hand count taken straight from `kanban.db`, `jobs.json`, and `inbox.list` at the same moment (a recorded comparison).
4. **Inclusion rules proven by tests**: automated tests cover every row of the inclusion table (needs_input, capability, and untyped blocked cards in; review in; approvals/clarify in; failures at the threshold in, including the daily-job streak-of-one case; dependency, transient, scheduled, and non-blocked cards out; each event appears in exactly one place).
5. **All six mockup fixes verified**: each has a named automated test or a recorded visual check in light, dark, and one custom skin, on desktop and phone width.
6. **Read-only proven**: a test opens the backend's read paths against a database file that is mode 0444 and a copied `jobs.json` and asserts no write, no new file, and an unchanged hash (the state file is written only by `PUT /state`); a static check fails the build if a GET handler can reach a write call; the page makes zero model calls (asserted by counting provider requests during a render).
7. **Actions work end to end**: an approve with a typed note, an option choice, a review accept, an approval allow, and a report reply each produce the expected change on the card/session, appear once, and the undo window cancels a send.
8. **Degrades safely**: with a profile gateway down, a missing `jobs.json`, and a free-text (non-ask) block reason, the page still renders, labels the gap, and never shows fabricated counts.
9. **CI green on `main`**: Biome, `tsc --noEmit`, the Node test runner, pytest, `hermes plugins validate`, and the committed-bundle-equals-fresh-build check pass in GitHub Actions; `openspec validate add-mission-control-page` passes.
10. **Documented**: README explains install, enabling both halves, the ask-block format (the parser contract), and known limits. Bot adoption of the ask block is handled by the chief of staff and is not a condition of this change.
