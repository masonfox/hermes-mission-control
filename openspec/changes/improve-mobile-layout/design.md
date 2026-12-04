# Design: improve-mobile-layout

## Context

See proposal.md (Why) for the problem. Current state, as observed in the code:

- **How the layout switches.** The page reads `host.state.viewport.narrow` once in `src/ui/page.tsx` and exposes it as `ctl.narrow`. Every phone branch keys off that flag. There are no CSS media queries; styles are inline objects in `src/ui/styles.ts`, plus one scoped `<style>` in `src/ui/page-style.tsx` for rules inline styles cannot express.
- **Needs you (`src/ui/needs-you.tsx`).**
  - `ItemHead` already has a narrow branch. Line 1 holds tag · bot · wait (all `s.meta`, tertiary 12 px). Then comes `CardTitle` with the inline `(t_id)` and `overflowWrap: anywhere`.
  - After that, `ActionStrip` with `s.actions` (flex, wrap, left-aligned), holding `Button size="sm"` and a ghost ⋯ `Button size="sm"`. In the harness stub an `sm` button is about 24 px tall.
- **In flight (`src/ui/in-flight.tsx`).**
  - The bot head is `botGrid(narrow)`: a 6 px `StatusDot`, then the name, then the status line from `botStatusParts`, e.g. "2 scheduled".
  - When the row is not compact, the head also shows the cron line from `cronLine`, e.g. "5 jobs · last checked … · next …".
  - The expansion shows the cron line again when compact, then a "Scheduled jobs" heading, then one `s.meta` line per job (`JobVM.line`, joined with middots, tertiary).
  - Times come from `formatClock`, which has three tiers by design: same day "7:01 AM", within 6 days "Fri 7:00 AM", otherwise "Dec 23 5:57 AM".
- **Totals.** The In-flight totals are the section `aside` in `page.tsx`, built by `totalsLine` (`src/core/totals.ts`) as one middot-joined string.
- **Harness.** The harness phone width is 400 px (`scripts/harness/main.js`, `sdk-stub.js` viewport atom, `scripts/visual/browser.mjs`). `scripts/visual/capture.mjs` captures frames 1, 3 and 5 plus the live fallback in three themes from the committed `desktop/plugin.js`. There is no mobile scenario with a never-run job or 5 jobs on one bot. The harness server serves `desktop/plugin.js` at a fixed path.

## Goals / Non-Goals

**Goals:**

- The phone Needs-you row and the In-flight section read clearly at 390 px and meet 44 px tap targets.
- Desktop output stays byte-for-byte the same: the same DOM styles on the desktop path, proven by a pixel diff.
- Before/after evidence at 390 px is reproducible from the harness.

**Non-Goals:**

- Changing desktop layout or the design frames. Frame 5's 400 px harness capture stays, but its built image will change because it renders the phone branch. That supersession is intended and is recorded at apply time.
- Changing what data is shown, the write paths, the undo queue, or keyboard behavior.
- Changing the bot dot tone mapping (`good` / `muted` / `bad`). See D6.
- Expanded-item panels (`TwoColumn`, the recommends panel). They already stack on phone, and no complaint targets them.

## Decisions

### D1. Phone-only branches, never shared-style edits

Every change goes into an existing `ctl.narrow` branch or a new narrow-only style entry. Existing `s.*` entries used on desktop are not edited. New entries are added beside them (`s.phoneCard`, `s.phoneActions`, `s.jobCard`, `s.chipGrid` and so on).

- **Why:** the desktop pixel diff (D9) must be exactly zero. Touching a shared style risks a sub-pixel change.
- **Alternative rejected:** CSS media queries in `PAGE_CSS`. The host decides "narrow" (for example a narrow desktop pane), not the browser width, so a media query could disagree with `ctl.narrow`.

### D2. Needs-you phone card structure

```
┌───────────────────────────────────────────┐
│ [Decision]  ops                 waiting 4h │  header: tag, bot (tertiary) | wait (secondary, 600, right)
│ Arm the dead-man's switch for the nightly  │  title: 15px/600, full width
│ re-index of the ingest queue               │
│ t_9f2c1a77 · Rec: Arm it.                  │  meta: id (dim id style) · rest
│ ┌───────────────────────────────┐ ┌──────┐ │
│ │        Arm it (44px tall)     │ │  ⋯   │ │  actions: grid [1fr | 44px], full width
│ └───────────────────────────────┘ └──────┘ │
└───────────────────────────────────────────┘
```

- **Urgency hierarchy:** the wait is the only bold, brighter element in the header. Stale waits keep amber, per the Color meaning requirement; no new color is introduced.
- **Action row layout:** `display: grid`. Columns are `1fr` for one main action, `1fr 1fr` for Allow and Deny, plus `44px` when ⋯ is present. `OpenThread` takes the `1fr` slot.
- **Expanded rows:** the row keeps only ⋯ (the existing behavior), right-aligned in the same grid, with the first column empty.

### D3. 44 px targets via a scoped rule

The kit `Button` takes `size` (`sm` / `default` / `xs`) and `style`. `style` reaches the stub, but the real Hermes kit's padding classes may win over an inline `minHeight`.

- **Approach:** add one rule to `PAGE_CSS`: `[data-mc-phone-actions] button{min-height:44px;min-width:44px}`, with the attribute repeated if specificity requires it, as is already done for the reply field. The phone action container carries that attribute.
- **Why:** the rule only matches inside the phone action container, so desktop is unaffected. It survives kit class changes.
- **Verification:** the bounding box is checked in the harness (task 6.4); the real-webapp check is best-effort (see Risks).

### D4. Card id position and hyphen handling

`CardTitle` gains `idPlacement: 'inline' | 'none'` (default `'inline'`) and `keepHyphens?: boolean`.

- **Phone Needs-you rows** pass `'none'` and render the id at the start of the meta row with the existing `s.cardId` style. The search fields are unchanged; the id is still in `vm.search`.
- **`keepHyphens`** splits the title on whitespace and wraps each token that contains an internal hyphen (`\w-\w`) and is 24 characters or fewer in a `white-space: nowrap` span. Longer tokens (paths, slugs) fall back to `overflowWrap: anywhere`, so they cannot overflow at 390 px.
- **Alternative rejected:** replacing "-" with U+2011 (non-breaking hyphen). It changes copied text and search highlighting, and some fonts render U+2011 poorly.

### D5. In-flight phone structure

- **Totals:** `totalsParts()` is added to `src/core/totals.ts`, returning `{ key, text, accent }[]`. `totalsLine` becomes `totalsParts().map(p => p.text).join(' · ')`, which produces the same string, so existing tests pin it.
  - `PageModel` gains `totalsParts`.
  - `page.tsx` renders chips when narrow. The container is `display: grid; grid-template-columns: 1fr 1fr; gap: 6px`. Each chip has a 1 px stroke border, 12 px text, `white-space: nowrap` and ellipsis as the last resort; the longest chip, "4 waiting on cards/time", fits at 390 px.
  - The section head already stacks on narrow (`sectionHead(narrow)`), so the chips span the full width under the title.
- **Bot status:** `botStatusParts` takes an optional `{ labeled: true }`, which uses the new `inFlight.scheduledCards` string. The page model builds both `parts` (desktop, unchanged) and `phoneParts`.
- **Cron dedupe:** on narrow, the head never shows the cron line.
  - The expansion replaces the cron line and the "Scheduled jobs" heading with one heading, `inFlight.jobsHeadingCount` ("Scheduled jobs · 5").
  - A bot with no jobs, or with unreadable job state, keeps its existing gap text ("No scheduled jobs" / "Job state unavailable") in place of the heading.
- **Chevron:** `Row` takes an optional `chevronTone`. Narrow In-flight rows pass `'strong'`, which uses the secondary color and 14 px.
- **Status dot:** on narrow, the `style` override is `{ width: 8, height: 8 }`. The grid's first column is 14 px, so it fits.

### D6. Status dot color: size, not new semantics

The gray dots are the `muted` tone, which the spec assigns to idle and scheduled-only bots ("Idle" with a gray dot, in-flight-rollup "One row per bot"). Changing the tone mapping would change desktop and contradict that spec.

- **Approach:** "state color" is delivered where the state lives, on the job rows. Pills are tinted by job state: ok uses `--ui-green`, the same variable as the `good` dot; failed and delivery failed use `--ui-red`; paused and not run yet are neutral with a stroke border.
- **Pill dot (joint-review amendment 1):** each job status pill begins with a 6 px dot in the pill's state color: `--ui-green` for ok, `--ui-red` for failed and delivery failed, and the neutral stroke color for paused and not run yet. This answers "status dots ... no state color" where the state lives.
- **Bot dots on phone:** larger (8 px) but tone-unchanged, by design.
- **Recorded assumption (kept at joint review, flagged for Mason's later veto):** bot-level dot tones are unchanged. The PR body and `build-report.md` must say so plainly, so Mason can ask for a distinct "scheduled" tone in a follow-up.

### D7. Job card model and the day-prefixed time

`JobVM` gains `status: { text, tone: 'ok' | 'bad' | 'neutral' }`, `last: string` and `next: string`. `line` stays unchanged for desktop.

- **`last`:** `formatDayClock(last_run_at)`, or `inFlight.never` ("Never") when the job has never run.
- **`next`:** `inFlight.pausedNext` ("Paused") when the job is paused or disabled. Otherwise `formatDayClock(next_run_at)`, or "—" when there is none.
- **`formatDayClock`** in `src/core/time.ts` is `formatClock` with a "Today" prefix on the same-day tier ("Today" comes from the i18n bundle). The weekday and date tiers are identical to `formatClock`.
  - **Why:** the complaint is three different shapes. A uniform "<day> <time>" shape fixes the scan without inventing relative times ("in 3h"), which would conflict with the Single time format requirement.
  - **Scope:** used only in phone job fields; desktop and the other phone strings keep `formatClock`.
- **Layout:**
  - Line 1 is `grid-template-columns: minmax(0,1fr) auto`: the name in primary 13 px/600, the pill on the right. The pill is `inline-flex` with a leading 6 px round dot (`gap: 4px`) colored from `status.tone` (D6).
  - Line 2 is a two-column grid of `{label, value}`. The label uses the existing `s.fieldLabel` style (11 px uppercase tertiary), and the value is secondary 13 px.
  - Cards are separated by a 1 px stroke line.

### D8. Harness: a true 390 px phone and a `mobile` scenario

- **Width:** `w=mobile` gives a 390 px pane and `narrow: true`. `w=phone` stays 400 px, so frame 5 and its side-by-side do not move.
  - This touches `main.js`, the `sdk-stub.js` viewport atom, and `browser.mjs` `openHarness`, which maps `w` to the viewport width.
- **`mobile` scenario** in `fixtures.js`:
  - Needs you: a blocked ops Decision titled "Arm the dead-man's switch for the nightly re-index of the ingest queue" (⋯ present, waiting 4h). A stale librarian Review with a long hyphenated title. An Approval (Allow/Deny). A Failed job.
  - Board totals give "2 waiting on you · 4 waiting on cards/time · 5 scheduled · 140 done · 1 snoozed", and one card is snoozed in state.
  - Cron: the ops bot has 5 jobs: ok today, ok on another weekday, last run more than 7 days ago, never run, and paused. Another bot has a failing job.
  - The clock is `CLOCK.morning`.
- **Before images:** `serve.mjs` honors `MC_PLUGIN_BUNDLE=<path>` to serve an alternate bundle. Capture runs the mobile shots twice:
  - "before" from the base bundle, extracted with `git show efbbdb0:desktop/plugin.js` into a temp file;
  - "after" from the working `desktop/plugin.js`.
  - The before images are committed once, so later runs only regenerate after, unless `--before` is passed.

### D9. Desktop regression diff

New `scripts/visual/desktop-diff.mjs`, run as part of `npm run visual`:

- It captures five desktop shots with the base bundle and with the current bundle: frame 1 (busy, expanded, dark), frame 3 (healthy), and the live fallback in dark, light and skin. The clock, viewport and `deviceScaleFactor: 1` are fixed, and animations are disabled.
- It compares each pair pixel by pixel in Chromium: both PNGs are drawn to canvases and `getImageData` arrays are compared. The tolerance is zero.
- On any difference it writes a red-overlay diff PNG to `docs/visual-checks/desktop-diff/` and exits non-zero.
- No new dependency: it uses the Playwright already used by the visual scripts.
- The base revision defaults to `efbbdb0` and can be overridden with `--base <rev>`.

## Risks / Trade-offs

- [The real Hermes kit `Button` ignores `min-height` or uses `!important`] → D3 uses a scoped selector with raised specificity. The enforced check is the harness bounding-box measurement (task 6.4: at least 44 × 44 px, failing the run otherwise). A check in a real Hermes webapp at 390 px (Safari responsive mode or iPhone) is best-effort, not a blocker (joint-review amendment 2): if it cannot be done headlessly, `build-report.md` and the PR body record it as UNVERIFIED.
- [Pixel diff flakes from font rendering or timing] → the same machine, browser, clock and fonts are used for both bundles within one run. If a flake still appears, it shows up as a non-zero diff to investigate, not a lowered tolerance.
- [`viewport.narrow` is set at widths larger than a phone (e.g. a narrow desktop pane)] → the phone card layout then appears there too. It is acceptable, and arguably better, because the old narrow layout was already used there.
- [Two status lines (`parts`, `phoneParts`) can drift] → both come from one `botStatusParts` call with one flag, and a unit test pins both outputs for the same input.
- ["Today" prefix only in phone job fields] → it is a narrow, documented exception in Single time format. The spec delta records it, so it is not a silent inconsistency.

## Migration Plan

UI-only. Rebuild `desktop/plugin.js` with `npm run build` and ship it as usual. Rollback is reverting the commit; no state or data migration is needed.

## Assumptions recorded (no questions asked, per the standing rule)

1. "Mobile" means the host's `viewport.narrow`, not a CSS breakpoint (D1).
2. The bot dot tone mapping is unchanged; state color goes on the job pills, each led by a 6 px state-colored dot (D6). Kept at the joint review and flagged for Mason's later veto in the PR body and `build-report.md`.
3. The card id moves to the meta row only in Needs-you collapsed rows on phone. In-flight card references keep the inline id (D4).
4. The uniform time shape is "<day> <time>" with "Today", applied to phone job fields only (D7).
5. The existing 400 px `w=phone` harness mode stays for frame 5, and the new 390 px `w=mobile` carries the mobile checks (D8).
6. The "before" baseline is efbbdb0, the branch base, which includes the two description-dedupe commits.
