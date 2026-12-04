# Proposal: improve-mobile-layout

## Why

On a phone (about 390 px wide, iPhone Safari) the NEEDS YOU and IN FLIGHT sections are hard to scan and hard to tap. Mason's screenshot of the current build shows:

- **Needs you:** actions hug the left edge, and ⋯ is smaller than a 44 px tap target. The inline "(t_xxxx)" adds noise. Titles break at hyphens ("dead-" / "man's"). Every part of the meta line (Decision, ops, waiting 4h) has the same weight, so urgency is unclear.
- **In flight:** the totals line wraps and leaves "snoozed" orphaned on its own line. The bot's "2 scheduled" and the cron "5 jobs" read as duplicate headers, and the chevrons are faint. Each job row is one run-on middot string in small, low-contrast text. Times appear in three shapes (7:01 AM / Fri 7:00 AM / Dec 23 5:57 AM). A never-run job has a different structure from the others. The status dots are tiny and gray.

The desktop layout was just tuned against the design frames (revise-mission-control-ui). Any fix must be confined to phone width and must leave desktop pixel-identical.

## What Changes

All changes apply only when the host reports a narrow viewport (`viewport.narrow`). Desktop rendering does not change.

- **Needs-you collapsed row on phone becomes a stacked card:**
  - A header line holds the type tag, the bot and the wait. The wait is the most prominent item, and stale waits stay amber.
  - The title spans the full width. Hyphenated words do not break at the hyphen.
  - The meta row sits under the title and carries the card id, dim and small, instead of the id sitting inline in the title.
  - Actions go in a full-width row at the bottom: the main action or actions fill the row, ⋯ sits at the right edge, and every control is at least 44 × 44 px.
- **In-flight totals on phone** render as a two-column grid of chips, one chip per figure, so no figure is ever orphaned. "Waiting on you" keeps the accent color.
- **In-flight bot rows on phone:**
  - The kanban figure is labeled "2 scheduled cards", so it no longer reads like the cron count.
  - The expansion shows one "Scheduled jobs · 5" heading instead of the separate cron summary line plus the existing "Scheduled jobs" heading.
  - The chevron is larger and higher contrast.
  - The status dot is 8 px, up from 6 px. Its tone mapping is unchanged by design (muted for idle and scheduled-only bots); state color lives on the job pills.
- **Scheduled-job rows on phone become two-line cards:**
  - Line 1: the job name, plus a status pill colored by state (ok, failed, delivery failed, paused, not run yet), led by a 6 px dot in the pill's state color (green / red / neutral).
  - Line 2: two labeled fields, LAST and NEXT.
  - Every job uses the same fields. A never-run job shows "Never" for LAST, and a paused job shows "Paused" for NEXT.
  - Times use one day-prefixed shape: "Today 7:01 AM", "Fri 7:00 AM" or "Dec 23 5:57 AM".
- **Harness and visual check:**
  - New 390 px phone width.
  - New `mobile` fixture scenario: a never-run job, a bot with 5 jobs, long hyphenated titles, a blocked decision with ⋯, an approval, and totals that include "snoozed".
  - Before/after 390 px screenshots of both sections.
  - A desktop-regression pixel diff against the pre-change bundle.

There are no breaking changes, and no data, route or write-path changes.

## Capabilities

### New Capabilities

None. The phone behavior belongs to the existing page, queue and rollup capabilities.

### Modified Capabilities

- `needs-you-queue`: "Collapsed dense rows" changes its Phone scenario from left-aligned actions to a stacked card with full-width actions. Adds "Phone tap targets".
- `in-flight-rollup`: adds "Phone totals as chips", "Phone bot row headers", "Phone bot status dot" and "Phone job rows".
- `mission-control-page`: "Card naming" gains a phone exception: in a Needs-you collapsed row the id moves to the meta row and hyphenated words do not split. "Single time format" gains the day-prefixed form for phone job fields.

Archive order: the MODIFIED deltas target requirements that `add-mission-control-page` and `revise-mission-control-ui` introduce. Archive those two first.

## Impact

- **Code:**
  - `src/ui/needs-you.tsx` (phone `ItemHead` and the action row).
  - `src/ui/in-flight.tsx` (phone bot row and job cards).
  - `src/ui/page.tsx` (phone totals chips).
  - `src/ui/parts.tsx` (a `CardTitle` option for the id position and no-break hyphens).
  - `src/ui/styles.ts` (new phone-only style entries).
  - `src/ui/page-style.tsx` (one scoped rule giving kit buttons a 44 px minimum height inside the phone action row).
  - `src/core/page-model.ts`, `src/core/totals.ts`, `src/core/time.ts` (new structured, additive fields: totals parts and job status/last/next; the existing strings are unchanged).
  - i18n bundle (new labels).
- **Tooling:**
  - `scripts/harness` (a 390 px width and the `mobile` scenario).
  - `scripts/harness/serve.mjs` (optional alternate bundle via env).
  - `scripts/visual` (mobile captures and the desktop diff).
- **Bundle:** `desktop/plugin.js` is rebuilt.
- **Dependencies:** none added.
