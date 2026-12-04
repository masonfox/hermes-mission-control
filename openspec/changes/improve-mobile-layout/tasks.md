# Tasks: improve-mobile-layout

## 1. Review gate and baseline

- [x] 1.1 Joint review of this proposal is recorded in `openspec/changes/improve-mobile-layout/decision.md`, which covers the design assumptions 1–6 (especially D6, the bot dot tone, and D7, the "Today" prefix). Verify the file exists and every assumption is marked kept or changed before any code task starts.
- [x] 1.2 Add `MC_PLUGIN_BUNDLE` support to `scripts/harness/serve.mjs`: when it is set, `/desktop/plugin.js` serves that file. Extend `tests/ts/harness-serve.test.ts` with a case that sets the env var and checks that the alternate bytes are served. Verify with `npm test`.
- [x] 1.3 Add the `w=mobile` harness width: a 390 px pane with `narrow: true`, in `main.js`, the `sdk-stub.js` viewport atom and `browser.mjs` `openHarness`, leaving `w=phone` at 400 px. Verify `npm run harness` with `?w=mobile` renders a 390 px pane, and that frame 5 output is unchanged.
- [x] 1.4 Add the `mobile` scenario to `scripts/harness/fixtures.js` (design D8):
  - a blocked ops Decision titled "Arm the dead-man's switch for the nightly re-index of the ingest queue";
  - a stale Review with a long hyphenated title;
  - an Approval and a Failed item;
  - totals "2 waiting on you · 4 waiting on cards/time · 5 scheduled · 140 done · 1 snoozed";
  - an ops bot with 5 jobs (ok today, ok another weekday, last run more than 7 days ago, never run, paused) and a failing job on another bot.

  Verify with the harness at `?scenario=mobile&w=mobile`.
- [ ] 1.5 Add the mobile captures to `scripts/visual/capture.mjs`. Write `docs/visual-checks/mobile/{needs-you,in-flight}-after.png` from the current bundle at `w=mobile`, with ops expanded for In flight. With `--before`, also write the `-before.png` pair from the base bundle (`git show efbbdb0:desktop/plugin.js` into a temp file, served via `MC_PLUGIN_BUNDLE`). Run `npm run visual -- --before` now, before any UI change, and commit the before images. Verify both before PNGs exist and show the current poor layout.
- [ ] 1.6 Add `scripts/visual/desktop-diff.mjs` (design D9) and call it from `visual.mjs`:
  - captures: frame 1, frame 3, and the live fallback in dark, light and skin;
  - comparison: base bundle against current bundle, zero tolerance;
  - on failure: diff PNGs in `docs/visual-checks/desktop-diff/` and a non-zero exit.

  Verify that it passes with no UI change. Verify that it fails when a deliberate 1 px desktop style tweak is applied, then revert the tweak.

## 2. View-model additions (additive; desktop strings unchanged)

- [ ] 2.1 Add `totalsParts()` to `src/core/totals.ts` and rebuild `totalsLine` on it. Add `totalsParts` to `PageModel`. Extend `tests/ts/totals.test.ts` so that `totalsParts` text joined with " · " equals `totalsLine` for the existing cases, and so that the "waiting on you" part is flagged as accent. Verify with `npm test`.
- [ ] 2.2 Add the `{ labeled: true }` option to `botStatusParts`, which uses the new `inFlight.scheduledCards` string ("<n> scheduled cards"). Add `phoneParts` to `BotRowVM`. Add tests pinning `parts` (unchanged) and `phoneParts` for a scheduled-only bot. Verify with `npm test`.
- [ ] 2.3 Add `formatDayClock` to `src/core/time.ts`, which adds the "Today" prefix on the same-day tier only (i18n `time.today`). Extend `tests/ts/time.test.ts` with three cases: same day "Today 7:01 AM", weekday "Fri 7:00 AM" and far date "Dec 23 5:57 AM". Verify with `npm test`.
- [ ] 2.4 Extend `JobVM` with `status { text, tone }`, `last` and `next` (design D7; new i18n strings `inFlight.never` and `inFlight.pausedNext`), keeping `line` unchanged. `status.tone` drives both the pill tint and its leading dot color (D6). Add tests in `tests/ts/view-model.test.ts` covering:
  - an ok job (tone ok, LAST and NEXT day-prefixed);
  - a never-run job (LAST "Never");
  - a paused job (NEXT "Paused");
  - a failed job and a delivery-failed job (tone bad);
  - a never-run job and a paused job (tone neutral);
  - an unchanged `line` for each.

  Verify with `npm test`, and with `tests/ts/i18n.test.ts` passing for the new keys.

## 3. Needs-you phone card

- [ ] 3.1 Add the `CardTitle` options `idPlacement` and `keepHyphens` in `src/ui/parts.tsx` (design D4). The defaults reproduce the current output exactly. Verify with a test in `tests/ts/needs-you-page.test.ts` (or a new `parts.test.ts`) asserting that hyphenated tokens of 24 characters or fewer are wrapped in nowrap spans and that the default render is unchanged.
- [ ] 3.2 Rewrite the narrow branch of `ItemHead` in `src/ui/needs-you.tsx` to the D2 card: a header with the tag and bot on the left and the wait (strong, right) on the right; the title with `idPlacement="none"` and `keepHyphens`; and a meta row starting with the id. Add the new narrow-only style entries to `src/ui/styles.ts`, leaving existing entries untouched. Verify in the harness at `?scenario=mobile&w=mobile` that the header, title and meta order match D2 and that stale waits are amber.
- [ ] 3.3 Replace the narrow `ActionStrip` with the full-width grid action row carrying `data-mc-phone-actions`, and add the 44 px scoped rule to `PAGE_CSS` in `src/ui/page-style.tsx` (design D3). Verify in the harness that the main action spans the row, that Allow/Deny split it equally, and that ⋯ sits at the right edge.
- [ ] 3.4 Add a page test (`tests/ts/needs-you-page.test.ts`) asserting that, with `narrow: true`:
  - the id renders in the meta row rather than in the title;
  - the action container carries `data-mc-phone-actions`.

  With `narrow: false` the markup must be unchanged from before (the existing assertions keep passing). Verify with `npm test`.

## 4. In-flight phone layout

- [ ] 4.1 Render the totals as the two-column chip grid when narrow, in `src/ui/page.tsx`, with "waiting on you" in the accent color. Verify in the harness at 390 px that five chips sit in three rows and that no figure is orphaned.
- [ ] 4.2 In the narrow bot row (`src/ui/in-flight.tsx`):
  - use `phoneParts`;
  - show no cron line in the head;
  - use an 8 px status dot;
  - pass a strong chevron tone through `Row` (`src/ui/parts.tsx`, optional prop, default unchanged).

  Verify in the harness that the head reads "2 scheduled cards" and the chevron uses the secondary color.
- [ ] 4.3 In the narrow bot expansion, use a single "Scheduled jobs · <n>" heading, or the existing gap text when there are no jobs or the state is unreadable, followed by D7 job cards: name plus a tinted status pill that begins with a 6 px dot in the pill's state color (green / red / neutral), then the LAST and NEXT fields. Keep the bot dot tone mapping unchanged. Verify in the harness that the never-run and paused jobs have the same structure as ok jobs, that the failing job's pill and dot are red, that ok pills have green dots, and that neutral pills have neutral dots.
- [ ] 4.4 Add page tests for the narrow In-flight markup: the chip count matches `totalsParts`; the jobs heading includes the count; every job renders both LAST and NEXT labels; and the `narrow: false` output is unchanged. Verify with `npm test`.

## 5. Build and docs

- [ ] 5.1 Run `npm run build` to rebuild `desktop/plugin.js`, then run `npm run check`. Verify that it is green (lint, typecheck, tests, bundle check).
- [ ] 5.2 Document the `w=mobile` mode, the `mobile` scenario, `MC_PLUGIN_BUNDLE`, `--before` and the desktop diff in the visual-check / harness docs (`docs/visual-checks/README.md`, or the header comments of the touched scripts if no README exists). Verify that the documented commands run as written.

## 6. Verification (integration)

- [ ] 6.1 Run `npm run visual`. Verify:
  - it exits 0;
  - it writes `docs/visual-checks/mobile/needs-you-after.png` and `in-flight-after.png`;
  - the desktop diff reports 0 differing pixels for all five desktop shots;
  - the contrast check still passes.
- [ ] 6.2 Compare the before and after mobile images side by side against the ask. Needs you must show right/full-width 44 px actions, no inline id, unbroken "dead-man's", and an emphasized wait. In flight must show chips with no orphaned "snoozed", deduped headers, two-line job cards with LAST/NEXT, one time shape, a uniform never-run row, and colored pills each led by a state-colored dot. Record the result in `build-report.md`, and state plainly there and in the PR body that bot-level dot tones are unchanged by design (assumption 2, flagged for Mason's later veto).
- [ ] 6.3 Confirm the frame 1 and frame 3 side-by-side images are unchanged (they are covered by the diff in 6.1). Frame 5 is a narrow render, so it is expected to change. Regenerate `frame-5-side-by-side.png` and record in `build-report.md` how it now differs from design frame 5 and why (this change supersedes the frame-5 phone row layout).
- [ ] 6.4 Measure in the harness that ⋯ and the main action are at least 44 × 44 px (Playwright `boundingBox` in the capture script, failing the run if smaller). The harness measurement is the enforced check. Checking once in a real Hermes webapp at 390 px (Safari responsive mode or iPhone) that the kit buttons honor the rule is best-effort, not a blocker: if it cannot be done headlessly, record it as UNVERIFIED in `build-report.md` and the PR body. Note the result either way in `build-report.md`.

## Workflow follow-up

- Archive `add-mission-control-page` and `revise-mission-control-ui` before archiving this change (the MODIFIED deltas target their requirements).
- Archive this change after review and merge.
