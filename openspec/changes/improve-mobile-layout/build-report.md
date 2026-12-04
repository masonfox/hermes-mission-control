# Build report: improve-mobile-layout

Date: 2026-12-03. Branch `mc-mobile-layout`, base `efbbdb0`. Every task in `tasks.md` is done; each task or pair of tightly coupled tasks has its own commit.

## Bot-level dot tones are unchanged by design (flagged for Mason's veto)

**Bot-level status dot tones are unchanged by design.** On phone the bot dot is larger (8 px instead of 6 px), but it keeps the desktop tone mapping: muted (gray) for idle and scheduled-only bots, green when running or ready, red for a quiet failure. State color for scheduled jobs is on the job pills instead. Each pill is tinted by its state and starts with a 6 px dot in that state's color: green for ok, red for failed or delivery failed, neutral for paused or not run yet. This is design assumption 2, kept at the joint review. **It is flagged for Mason's veto:** if he wants a distinct "scheduled" tone on the bot dot, that is a small follow-up, and it would also change desktop.

## Verification results

| Check | Result |
|---|---|
| `npm run build` | ok. `desktop/plugin.js` is rebuilt, and check-bundle confirms that a fresh build is byte-identical to it |
| `npm run check` | green: lint (biome ci), typecheck, 309 tests pass and 0 fail, bundle check ok |
| `npm run visual` | exit 0 |
| Desktop diff (zero tolerance, against efbbdb0) | 0 differing pixels on all five shots: frame 1 (1100×1230), frame 3 (1100×862), live fallback dark, light and skin (1100×1507 each) |
| Desktop diff self-test | A deliberate 1 px change (section box radius 6 → 7) fails all five shots with about 220 px each and exits 1. The change was reverted, and the bundle hash returned to the original |
| Contrast check | ok in dark, light and skin (unchanged) |
| Tap targets (harness `boundingBox`, enforced) | ⋯ is 44 × 44 px and the main action "Arm it" is 281 × 44 px. All 6 phone action controls are at least 44 × 44 px. Self-test: the base bundle measures ⋯ at 34 × 22 and "Arm it" at 54 × 25, which fails the gate |

## 6.2 Before and after at 390 px, against the ask

Images: `docs/visual-checks/mobile/needs-you-{before,after}.png` and `in-flight-{before,after}.png` (scenario `mobile`, `w=mobile`, dark, ops expanded).

| Ask | Before | After |
|---|---|---|
| Actions hug the left edge; ⋯ is under 44 px | Small left-aligned buttons; ⋯ is 34 × 22 | A full-width grid row. The main action fills it, Allow and Deny split it 163/163 px, and ⋯ sits in a 44 × 44 column at the right edge. Every control is at least 44 px tall |
| Inline "(t_xxxx)" adds noise | The id is inline in the title | The title holds only the title. The meta row starts with the id in the dim id style: "t_9f2c1a77 · Rec: Arm it." |
| Titles break at hyphens | Breaks were possible after any hyphen | "dead-man's" and "re-index" are kept whole in nowrap spans (`re-index` wraps to the next line as a whole word). Tokens over 24 characters, such as `state-of-the-art-catalog-migration`, may still break, so nothing overflows |
| Urgency is unclear | Tag, bot and wait all had the same weight | The header puts tag and bot on the left and the wait on the right. The wait is bold in the secondary color, and amber when stale ("waiting 3d · stale") |
| "snoozed" is orphaned | The totals line wrapped, leaving "· 1 snoozed" alone on a line | Five chips in two columns (three rows); "1 snoozed" is a whole chip, and "waiting on you" is accent |
| "2 scheduled" and "5 jobs" look like duplicate headers; faint chevrons | Both counts appeared in the head, the cron line repeated, and the chevrons were tertiary 12 px | The head reads "2 scheduled cards" with no cron line. The expansion has one heading, "Scheduled jobs · 5". The chevron is 14 px in the secondary color |
| Run-on job rows, unlabeled fields | One middot string per job | Two-line cards: the name and a status pill, then LAST and NEXT fields with labels |
| Three time shapes | "7:01 AM", "Fri 7:00 AM" and "Dec 23 5:57 AM" | One day-prefixed shape: "Today 7:01 AM", "Mon 6:00 PM", "Nov 21 9:15 AM", "Dec 23 5:57 AM" |
| The never-run job has a different structure | "Disk SMART report · not run yet · next …" | The same card as every other job: a "not run yet" pill, "LAST Never" and "NEXT Dec 23 5:57 AM". The paused job shows "NEXT Paused" |
| Tiny gray dots, no state color | 6 px gray dots | Pills are colored by state, each led by a state-colored dot (green ok, red failed, neutral otherwise; the failing librarian job's pill measures as a red tint with a red dot). The bot dot is 8 px with its tone unchanged (see above) |

## 6.3 Frames 1, 3 and 5

- Frame 1 and frame 3 are unchanged. The zero-tolerance diff covers them, plus the three live-fallback shots, and all are 0 px. The committed `built/frame-{1,3}.png`, their side-by-sides and `live-fallback-*.png` were left untouched. A capture on this machine has different PNG bytes from the committed files (they were made on another machine), but base and current renders here match pixel for pixel.
- Frame 5 is a narrow render (400 px, `w=phone`), so it changes as intended. `built/frame-5.png` and `frame-5-side-by-side.png` were regenerated (again after the review fix that puts the id inline in an expanded row's title). This change supersedes the frame-5 phone row layout. Differences from design frame 5:
  - The wait is right-aligned in the header and bold, instead of being inline with the tag and bot.
  - A collapsed row has the id at the start of its meta row, not inline in the title. An expanded row shows the id inline in its title (as the frame does), with no meta-row id.
  - Actions are a full-width 44 px row with ⋯ in a right-edge column, instead of small left-aligned buttons.
  - An expanded row keeps only ⋯, on its own right-aligned line above the recommends panel.
  - In flight shows the totals as chips and labels bot rows "<n> scheduled cards"; the frame has one totals line.
  - Reason: the phone ask (tap targets, urgency, no inline id on collapsed rows, no orphaned totals).
  - `docs/visual-checks/README.md` records the same.

## 6.4 Tap targets

- **Enforced (harness):** `scripts/visual/capture.mjs` measures Playwright `boundingBox` (and effective opacity) for all six expected controls by row: ⋯ and "Arm it" on the blocked decision, Allow and Deny, Accept on the review, and Open thread on the failed job. It also measures every other control in a `[data-mc-phone-actions]` row. The run fails if any control is missing, hidden or smaller than 44 × 44. Final run: ⋯ 44 × 44; Arm it 281 × 44; Allow and Deny 163 × 44; Accept and Open thread 331 × 44; opacity 1 for all. Added during review: capture also checks that the five totals chips sit at their expected two-column, three-row positions without overlap, each on a single line. A real Playwright click on "Arm it" must hold the decision ("Arm it · ops will resume") while the row stays collapsed.
- **Real Hermes webapp at 390 px (Safari responsive mode or iPhone): UNVERIFIED.** It cannot be done headlessly from this environment: there is no Hermes login or webapp here, and no device. This check is best-effort under joint-review amendment A2, so it does not block. The risk is that the real kit `Button` ignores the scoped rule `[data-mc-phone-actions][data-mc-phone-actions] button{min-height:44px;min-width:44px}`, which uses doubled-attribute specificity. The PR body must carry this UNVERIFIED line.

## Decisions taken during apply (no questions asked, per the standing rule)

| # | Decision | Why |
|---|---|---|
| B1 | All work was done in this session, not fanned out to Orca workers | The tasks form one dependency chain (baseline → model → UI → tests → visual), and every UI task needs the desktop diff run in the same worktree. Parallel workers would have contended for one bundle and one set of PNGs |
| B2 | 3.2 and 3.3 share a commit, and so do 4.2 and 4.3 | The card and its action row, and the bot head and its expansion, are one component change each. Splitting them would leave a commit with a half-built phone row |
| B3 | `totalsParts` already existed (it returned `string[]`); it now returns `{ key, text, accent }[]`, and `totalsLine` joins it | Design D5. Its only caller was `totalsLine` |
| B4 | `PageModel.totalsNote` was added beside `totalsParts`, so "Counts may be incomplete." shows under the chips | The desktop line appends that note; the chips must not lose it, and it is not a figure |
| B5 | The hyphen splitting lives in a pure `src/core/hyphen-words.ts` | It can be unit-tested without the UI bundle |
| B6 | The neutral pill dot uses `--ui-text-quaternary` rather than the stroke color | The stroke color is nearly invisible as a 6 px fill. Quaternary is the same neutral the muted bot dot uses. The neutral pill border stays the stroke color, per D6 |
| B7 | The pill text stays secondary; the tint (16 % mix) and the border (55 % mix) carry the state color | Green or red text on a tinted fill reads poorly in light themes; the dot and the tint carry the meaning |
| B8 | The In-flight aside on phone uses a new `s.phoneAside` (`alignSelf: stretch`) | The shared `sectionAside(narrow)` shrinks to content in the column head, so the chips would not span the width. Desktop still uses `sectionAside(false)` |
| B9 | Committed desktop PNGs (frames 1 and 3, live fallback) are not regenerated | They are pixel-identical to the base, and only machine-specific bytes differ. Regenerating them would add noise without a change |
| B10 | The page-test host gained a `narrow` option (`tests/ts/plugin-run.ts`, `page-harness.ts`) | This lets the phone branches be tested on the real page |
| B11 | `docs/visual-checks/desktop-diff/` is git-ignored | It holds failure-only output |

## Multi-review (Orca: codex reviewers and verifier, claude fixer)

- **Round 1.** Five codex lenses (correctness, security, tests, maintainability, spec) produced 19 findings, deduped to 19 (correctness-3 and spec-1 merged). The codex verifier confirmed all of them and refuted none.
  - **16 autofixed**, one commit each (`fix(review): <id> …`):
    - security-2, security-3, tests-3, security-1;
    - correctness-3 + spec-1: a paused or disabled job always gets a neutral "paused" pill on phone;
    - spec-2: In-flight card titles keep hyphenated words whole on phone;
    - correctness-1: a long bot name can no longer push the wait off the pane;
    - spec-3: an expanded phone row shows the id inline, not in the meta row;
    - spec-4: the phone tag is tertiary and regular weight, so the wait is the strongest header element;
    - maintainability-5, tests-2, tests-4, tests-1, maintainability-1;
    - correctness-2: phone search matches "<n> scheduled cards";
    - spec-5: an unreadable job state shows the gap on phone even if a jobs array is present.
  - Frame 5 was regenerated after spec-3.
- **Round 2** (scoped to the fixes) produced 5 findings, deduped to 4. All were autofixed: rr-correctness-spec-1, rr-correctness-spec-2 + rr-tests-maintainability-2, rr-tests-maintainability-1 and rr-tests-maintainability-3. Security was clean.
- **Round 3** (the last autofix round) produced 1 finding, rr3-1: phone search dropped rows whose visible quiet-failure note matched. Decided as fix (Phase 5) and fixed in a3efdca. A scoped re-review of that commit found nothing.
- **Decided without fixing** (coordinator, standing no-questions rule):
  - maintainability-4: won't fix. Removing `sectionAside`'s unreachable narrow branch means editing a shared desktop style entry, which D1 forbids.
  - maintainability-3: won't fix. `formatDayClock` recomputes the local day, but the cost is negligible (a handful of jobs), and `formatClock` stays the single source of truth.
  - maintainability-2: deferred. The three harness pane-width maps (`sdk-stub.js`, `main.js`, `scripts/visual/browser.mjs`) agree today; sharing one browser/node module is a tooling refactor outside this change.
- **Final state:** `npm run check` green (315 tests); `npm run visual` exit 0; desktop diff 0 px on all five shots.

## Incident

While verifying the documented `MC_PLUGIN_BUNDLE=<path> npm run harness` command on a fixed port (4399), another harness server was already listening on that port. It served a different Mission Control bundle, probably from another worktree's session. My cleanup step then stopped that process. Afterwards the command was re-verified on a free port (`PORT=0`), and only my own server was stopped. If another session's harness on port 4399 disappeared around 2026-12-03, this is why; restart it with `npm run harness`.
