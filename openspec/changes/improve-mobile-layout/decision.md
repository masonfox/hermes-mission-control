# Decision record: improve-mobile-layout (proposal review)

Date: 2026-12-03. Branch `mc-mobile-layout`, based on `mc-desc-fix` at efbbdb0 (which carries the two description-dedupe commits not yet in main). This file covers the proposal phase only; no code was changed.

## Reviewed baseline

| Revision | What it is |
|---|---|
| 8005099 (`docs(openspec): propose improve-mobile-layout`) on `mc-mobile-layout` | proposal.md, design.md, tasks.md, delta specs for needs-you-queue, in-flight-rollup, mission-control-page |

The amendments below are applied to those artifacts in the same commit as this file.

## Verdicts

### Proposal reviewer (this agent): proceed, with two wording fixes

Re-read against the original ask (`orca-briefs/mc-mobile-brief.md`):

- **Scope.** Every bullet of the ask maps to a spec requirement, a design decision and a task:
  - Needs you: actions/44 px → D2, D3, "Phone tap targets", tasks 3.3, 6.4. Inline id and hyphen breaks → D4, "Card naming" phone exception, tasks 3.1, 3.2. Urgency → D2 header (wait is the only bold element, stale stays amber), task 3.2.
  - In flight: orphaned "snoozed" → D5 chips, "Phone totals as chips", task 4.1. Redundant headers and faint chevrons → D5, "Phone bot row headers", task 4.2. Run-on job rows, unlabeled fields, three time shapes, odd never-run row → D7, "Phone job rows", "Single time format" exception, tasks 2.3, 2.4, 4.3. Gray dots → D6 (amended, see below).
- **Non-goals** are right: no desktop change, no data/write-path change, expanded panels untouched. The frame 5 change is named as an intended supersession (task 6.3) rather than hidden.
- **Acceptance criteria** are concrete and testable: spec scenarios at 390 px with exact strings, plus `narrow: false` output-unchanged assertions in tasks 3.4 and 4.4.
- **Assumptions** (design §Assumptions 1–6) are stated, each with a reason; none silently changes desktop.
- **Risks.** The two that matter are handled: kit buttons ignoring `min-height` (scoped `PAGE_CSS` rule plus a measured bounding box), and desktop drift (D1 "new style entries only" plus a zero-tolerance pixel diff against the efbbdb0 bundle, with a self-test that a deliberate 1 px tweak fails it, task 1.6).
- **Verification plan** covers every item of "Done means": `npm run check`, `npm run build`, before/after 390 px images for both sections, desktop diff, fixtures with a never-run job, long hyphenated titles and 5 jobs.

Two defects found and fixed in this commit:

1. The in-flight-rollup delta said the phone status dot "SHALL be larger and higher contrast", which contradicts D6 (tone unchanged; a muted 8 px dot is not higher contrast). Reworded: larger, same tone mapping, as a separate requirement "Phone bot status dot" with scenario "Bot dot tone unchanged".
2. The delta and proposal called the existing expansion heading "Jobs"; the code (`src/i18n/en.ts` `inFlight.jobsHeading`) renders "Scheduled jobs". Reworded to "Scheduled jobs" so the desktop scenario matches the real output.

### Coordinator (dev bot), recorded verbatim

> Verdict: PROCEED, with two amendments to apply to the proposal/design/tasks in the same commit set:
> 1. Status dots: Mason's ask lists "status dots tiny and gray, no state color". D6 keeps the bot dot tone mapping (spec: muted for idle/scheduled-only) and moves color to job pills. Keep that, but ALSO give each job status pill a leading 6px dot in the pill's state color (green/red/neutral), and say plainly in the PR body and build-report.md that bot-level dot tones are unchanged by design (assumption 2 kept, flagged for Mason's later veto). Update D6/D7 and tasks 2.4/4.3/6.2 accordingly.
> 2. Task 6.4's "real Hermes webapp at 390 px" check is best-effort, not a blocker: if it cannot be done headlessly, record it as UNVERIFIED in build-report.md and the PR body, with the harness bounding-box measurement (>=44x44) as the enforced check.
> Other assumptions 1, 3, 4, 5, 6: kept. Frame 5 change is accepted as an intended supersession.

## Amendments applied (this commit)

| # | Source | Change | Files |
|---|---|---|---|
| A1 | Dev amendment 1 | Each job status pill begins with a 6 px dot in its state color (green ok; red failed / delivery failed; neutral paused / not run yet). Bot dot tones unchanged by design; PR body and `build-report.md` must say so and flag it for Mason's veto. | design D6, D7, assumption 2; tasks 2.4, 4.3, 6.2; in-flight-rollup "Phone job rows" (+ scenarios); proposal |
| A2 | Dev amendment 2 | Real-webapp 390 px tap-target check is best-effort; UNVERIFIED in `build-report.md` and PR body if it cannot be done headlessly. The harness `boundingBox` ≥ 44 × 44 check is the enforced gate. | design D3, Risks; task 6.4 |
| A3 | Reviewer fix 1 | Phone bot dot: "larger" only, tone mapping same as desktop. Moved to its own requirement "Phone bot status dot" (keeps "Phone bot row headers" under the 500-character limit) with scenario "Bot dot tone unchanged". | in-flight-rollup "Phone bot row headers" and new "Phone bot status dot" requirement; proposal |
| A4 | Reviewer fix 2 | "Jobs" heading → "Scheduled jobs" heading (matches `inFlight.jobsHeading`). | in-flight-rollup; proposal |

## Evidence and test plan (summary of tasks 1.x and 6.x)

Baseline and tooling (before any UI change):

- 1.1 This file exists and marks assumptions 1–6 (gate for code tasks).
- 1.2 `MC_PLUGIN_BUNDLE` in `scripts/harness/serve.mjs`, with a test in `tests/ts/harness-serve.test.ts`.
- 1.3 `w=mobile` harness width (390 px, `narrow: true`); `w=phone` stays 400 px so frame 5 capture geometry does not move.
- 1.4 `mobile` fixture scenario: "dead-man's" blocked Decision with ⋯, stale long-hyphen Review, Approval, Failed item, totals including "1 snoozed", ops bot with 5 jobs (ok today, ok another weekday, >7 days ago, never run, paused), a failing job on another bot.
- 1.5 Mobile captures; "before" pair from the efbbdb0 bundle committed first.
- 1.6 `scripts/visual/desktop-diff.mjs`: frame 1, frame 3, live fallback dark/light/skin; base vs current bundle; zero tolerance; proven to fail on a deliberate 1 px tweak.

Integration verification:

- 6.1 `npm run visual` exits 0, writes the after images, desktop diff 0 px on all five shots, contrast check passes.
- 6.2 Before/after comparison against each item of the ask, including state-colored pill dots; `build-report.md` and PR body state bot dot tones are unchanged by design.
- 6.3 Frames 1 and 3 unchanged; frame 5 regenerated and its difference from the design frame recorded as an intended supersession.
- 6.4 Harness `boundingBox` ≥ 44 × 44 for ⋯ and the main action (fails the run). Real-webapp check best-effort; UNVERIFIED if not done.
- Plus 5.1 `npm run build` then `npm run check` green.

## Key assumptions and trade-offs

| # | Assumption (design §Assumptions) | Status |
|---|---|---|
| 1 | "Mobile" = host `viewport.narrow`, not a CSS breakpoint | kept |
| 2 | Bot dot tone mapping unchanged; state color on job pills | kept, extended by A1 (pill dots); flagged for Mason's later veto |
| 3 | Card id moves to the meta row only in phone Needs-you collapsed rows | kept |
| 4 | Uniform "<day> <time>" with "Today", phone job fields only | kept |
| 5 | `w=phone` 400 px stays for frame 5; new `w=mobile` 390 px for mobile checks | kept |
| 6 | "Before" baseline is efbbdb0 (includes the description-dedupe commits) | kept |

Trade-offs accepted: a narrow desktop pane also gets the phone cards (it already got the old narrow layout); two bot status strings (`parts`, `phoneParts`) pinned by one test; the "Today" prefix is a documented exception to Single time format.

## Disposition

**proceed.** The reviewer agrees with the dev verdict once A1–A4 are applied. `openspec validate improve-mobile-layout --strict` passes on the amended artifacts. No implementation has started; the next step is the apply phase beginning at task 1.1.

## Apply phase (2026-12-03)

Apply decisions B1–B11 and the verification results are recorded in `build-report.md`. Material ones: all tasks done in one session (no Orca fan-out, B1); the neutral pill dot uses `--ui-text-quaternary` (B6); the real-webapp 390 px tap-target check is UNVERIFIED per A2, with the harness gate enforced and passing.

## Multi-review decisions (2026-12-03)

The coordinator decided these without asking, per the standing rule. Details are in `build-report.md` under "Multi-review".

| Finding | Decision | Reason |
|---|---|---|
| rr3-1: phone search drops rows whose visible quiet note matches | fix (a3efdca) | One-line, phone-only change; desktop search unchanged |
| maintainability-4: unreachable narrow branch in `s.sectionAside` | won't fix | The fix edits a shared desktop style entry, which D1 forbids |
| maintainability-3: `formatDayClock` recomputes local days | won't fix | Negligible cost; `formatClock` stays the single source |
| maintainability-2: three harness pane-width maps | defer (follow-up) | Drift risk only; the maps agree today; a tooling refactor out of scope |
