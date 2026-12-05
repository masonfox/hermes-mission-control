# Visual checks (revise-mission-control-ui, tasks 4 and 7; improve-mobile-layout, tasks 1 and 6)

`npm run visual` renders the **committed** `desktop/plugin.js` in the local fixture harness (`scripts/harness/`)
with headless Chromium (playwright-core), with no network and no Hermes login. It runs four steps:

1. `scripts/visual/render-frames.mjs` renders design frames 1, 3 and 5 from `docs/design/Mission Control — Design Directions.pdf` with pdf.js into `design/frame-{1,3,5}.png`. This runs only when an output is missing, or with `npm run visual -- --frames`. The output is byte-identical across runs.
2. `scripts/visual/capture.mjs` captures the built page into `built/frame-{1,3,5}.png`. It composes `frame-{1,3,5}-side-by-side.png` (design left, built right) and writes `live-fallback-{dark,light,skin}.png`. It also writes the 390 px phone sections `mobile/{needs-you,in-flight}-after.png` (see [Phone layout](#phone-layout-improve-mobile-layout)) and measures the phone tap targets with Playwright `boundingBox`, failing the run when any expected control is missing from its row, hidden or under 44 × 44 px (⋯ and Arm it on the blocked decision, Allow and Deny on the approval, Accept on the review, Open thread on the failed job), or when any other visible control in a phone action row is under 44 × 44 px. It also fails the run unless the five In-flight totals chips form two columns over three rows at 390 px, each on one line (nowrap, no overflow, one line box).
3. `scripts/visual/desktop-diff.mjs` renders five desktop shots from the base bundle and from the working bundle and compares them pixel by pixel, with zero tolerance (see [Desktop regression diff](#desktop-regression-diff)). It exits non-zero on any differing pixel.
4. `scripts/visual/contrast.mjs` measures the reply field in dark, light and the preset skin. It exits non-zero on a miss.

The browser comes from `PLAYWRIGHT_CHROMIUM_PATH`, or else the newest `chromium-*` in the Playwright cache. Chromium runs with its sandbox on; set `MC_VISUAL_NO_SANDBOX=1` to turn it off only on a host that cannot run it (some containers, root on Linux). Every request outside the script's own 127.0.0.1 server (exact origin, port included) is aborted. React for the harness is vendored under `scripts/harness/vendor/`.

The harness replaces only the Hermes SDK (`scripts/harness/sdk-stub.js`). Its UI-kit stand-ins use the same `--ui-*` variables, and `harness.css` carries the real Hermes v0.23.6 `.desktop-input-chrome` rules. Those rules were copied from `apps/desktop/src/styles.css` at a6d60ed (tag v0.23.6), with the ring and card colors resolved from the nous dark, nous light and solarized presets. The page code is the real bundle.

## Harness options

Run the harness with `npm run harness` (`npm run build` first) and open http://127.0.0.1:4317/.

| Option | Meaning |
|---|---|
| `?scenario=busy\|healthy\|degraded\|frame1\|frame3\|live-fallback\|mobile` | Fixture data (`scripts/harness/fixtures.js`). `mobile` is the phone check: a blocked ops Decision "Arm the dead-man's switch for the nightly re-index of the ingest queue" with ⋯, a stale Review with a long hyphenated title, an Approval, a Failed job, one snoozed card (totals "2 waiting on you · 4 waiting on cards/time · 5 scheduled · 140 done · 1 snoozed"), and an ops bot with five jobs: ok today, ok on another weekday, last run more than 7 days ago, never run, and paused. The visual scripts render it at the morning clock (Thu 11:30 AM). |
| `?w=desktop\|phone\|mobile` | Pane width: `desktop` 1100 px; `phone` 400 px (narrow, the width of design frame 5); `mobile` 390 px (narrow, an iPhone). |
| `?theme=dark\|light\|skin` | Theme variables. |
| `?open=<card id>`, `?keys=j,j,Enter` | Expand an item; replay key presses after load. |
| `MC_PLUGIN_BUNDLE=<path> npm run harness` | Serve that file at `/desktop/plugin.js` instead of the working bundle, e.g. a pre-change bundle extracted into a fresh private directory: `d=$(mktemp -d) && git show efbbdb0:desktop/plugin.js > "$d/plugin.js" && MC_PLUGIN_BUNDLE="$d/plugin.js" npm run harness`. |

## Phone layout (improve-mobile-layout)

`npm run visual` writes `mobile/needs-you-after.png` and `mobile/in-flight-after.png`: the Needs-you and In-flight sections of the `mobile` scenario at `w=mobile` (390 px), dark, with the ops bot expanded in In flight. `npm run visual -- --before` also writes `mobile/{needs-you,in-flight}-before.png` from the base bundle (`git show <rev>:desktop/plugin.js`, served through `MC_PLUGIN_BUNDLE`); `--base <rev>` picks the revision, default `efbbdb0` (the branch base). The before pair is committed once, so later runs regenerate only the after pair.

## Desktop regression diff

`scripts/visual/desktop-diff.mjs` (also runnable alone: `node scripts/visual/desktop-diff.mjs [--base <rev>]`) captures frame 1 (`frame1`, `open=t_3b3fb006`), frame 3 (`frame3`) and the live fallback (`open=t_4853e306`) in dark, light and skin. It renders each once from the base bundle (default `efbbdb0`) and once from the working `desktop/plugin.js`, with the same browser, clock, viewport and `deviceScaleFactor: 1`, animations off. Each pair is compared pixel by pixel in Chromium (`getImageData`), with zero tolerance. On any difference it writes a red-overlay PNG per shot to `desktop-diff/` (git-ignored) and exits 1. It was proven to catch a deliberate 1 px change: the section box radius 6 → 7 px gave about 220 differing pixels per shot.

## Files

| File | Scenario | What it shows |
|---|---|---|
| `frame-1-side-by-side.png` | `frame1`, desktop, dark, `open=t_3b3fb006` | Frame 1: dense collapsed rows (tag column, bold title with dim id, meta line with `Rec:`, right-aligned main action and the ⋯ menu on blocked cards), one expanded two-column item with the "librarian recommends" panel, section headers with icons, aligned In flight and Reports columns |
| `frame-3-side-by-side.png` | `frame3`, desktop, dark | Frame 3: healthy, "Nothing needs you", calm empty state |
| `frame-5-side-by-side.png` | `frame1`, phone width, dark, expanded | Frame 5 at 400 px, now rendered with the improve-mobile-layout phone card (header with the wait on the right; collapsed rows: title without the inline id, meta row starting with the id, full-width 44 px action row with ⋯ at the right edge; the expanded row: id inline in its title, only ⋯ above the panel), totals chips and labeled bot rows; recommends panel first |
| `mobile/{needs-you,in-flight}-{before,after}.png` | `mobile`, `w=mobile` (390 px), dark, ops expanded | improve-mobile-layout before (efbbdb0) and after: the phone Needs-you card and the In-flight chips, bot rows and two-line job cards |
| `live-fallback-{dark,light,skin}.png` | `live-fallback`, desktop, `open=t_4853e306` | The live t_4853ea09 lettered ask (event 3061): options listed with letters and full text, short-label buttons, the rationale clamped with More, WHY clamped to 2 lines with `preview_finalize` and `invalid_format` as code chips, the reply box with Send & resume / Send note disabled with the helper; plus the null-reason card t_4853ea09 collapsed with Reply |
| `before-reply-dark.png` | `live-fallback`, the pre-fix bundle | The faint reply box this change fixes (Hermes input chrome: about 1.05:1 boundary) |

## Reply-field contrast (contrast.mjs, the field inside the expanded fallback card t_4853ea09)

The thresholds are a boundary of at least 3:1 against both the surrounding surface and the field fill, a placeholder of at least 4.5:1 against the field, and a visible focus. The boundary and placeholder thresholds apply both at rest and on focus (contrast.mjs measures the painted border in each state). Focus counts as visible when the border changes by at least 1.3:1, or an added outline is at least 3:1 against the surface.

| Theme | Boundary before → after (rest) | Boundary on focus | Placeholder before → after (rest and focus) | Focus |
|---|---|---|---|---|
| dark (nous) | 1.05:1 → **4.41:1** | **6.31:1** | 4.41:1 → **7.94:1** | border 1.43:1 step, plus a 6.31:1 accent outline |
| light (nous) | 1.11:1 → **3.86:1** | **4.12:1** | 3.86:1 → **8.73:1** | border 1.07:1 step, plus a 4.12:1 accent outline |
| skin (solarized light) | 1.10:1 → **3.69:1** | **3.34:1** | 3.69:1 → **7.67:1** | border 1.10:1 step, plus a 3.34:1 accent outline |

The rules live in `src/ui/page-style.tsx`. They use theme variables only: `--ui-text-tertiary` for the border, `--ui-text-secondary` for the placeholder and for hover, `--ui-accent` for focus, and `--ui-bg-elevated` for the fill. The live Webapp check (task 8.3) is still open.

## Remaining differences from the design, and why

**Frame 1**

- Row 1 ("missing_index") shows **Reply** instead of **Approve**. The fixture's ask is a plain question with RECOMMEND "original publication order" and no OPTIONS. The parser never guesses options, so there is no button to fill.
- The meta line ends "Rec: …." with a period, following the spec scenario ("Rec: Next ingest."). The frame's first row omits it.
- The headline omits "Everything else is moving.", because the frame-1 fixture has a failing job (ops infra scout). The headline rule is unchanged from add-mission-control-page.
- The design's Reports list includes "ops infra scout · run failed". In the built page that failed run is the job's failure note in In flight (classifier rule: a failed run's Inbox item has no report home).
- Report rows show "· bot · time" without the schedule ("every 4h", "hourly"): the Inbox item does not carry the schedule.
- The In flight totals carry "N waiting on you" and "waiting on cards/time" ahead of todo and scheduled. The split wording comes from mockup fix 2 in add-mission-control-page.
- Fonts, control heights and the icon glyphs come from the harness stand-ins. Hermes's kit sets them in the app, so the result is not pixel-exact.

**Frame 3**

- In flight shows one row per bot, not the single combined line with "Expand ▾". The per-bot rollup ("Collapsed by default when healthy") is unchanged from add-mission-control-page.
- The empty state says "Nothing needs you" (the spec wording) instead of "All clear."

**Frame 5** (superseded by improve-mobile-layout for the phone row layout)

- The collapsed phone row follows improve-mobile-layout design D2, not the frame: the wait sits right-aligned in the header (bold; amber when stale), the id moves from the title to the start of the meta row (alone when the row has no `Rec:`), and the actions fill a full-width row of 44 px controls with ⋯ in a 44 px column at the right edge (the frame shows left-aligned small buttons and the id inline).
- An expanded phone row shows the id inline in its title, dim and in parentheses (no meta-row id), and keeps only ⋯, right-aligned on its own line above the recommends panel.
- In flight on phone shows the totals as a two-column chip grid and labels the kanban figure "<n> scheduled cards"; the frame shows one totals line and "2 scheduled".
- The design shows the expanded question before the recommendation. The built page puts the recommends panel first on phone, as the design brief's phone rule requires.

## What the Hermes component kit cannot do, and the substitute used

| Gap | Substitute (in `src/ui`) |
|---|---|
| No line-clamp prop | `Clamp` in `parts.tsx`: inline `display: -webkit-box; -webkit-line-clamp: 2` (`s.clamp` in `styles.ts`) with a More/Less text button, shown only when `scrollHeight > clientHeight` |
| No copy chip or copy-button export | `ChipText` in `parts.tsx`: a `<button type="button" data-mc-chip>` styled with `--ui-inline-code-background` and the mono font; `navigator.clipboard.writeText`, falling back to text selection plus "Press Ctrl+C to copy" |
| No `::placeholder`, focus-state or field-boundary tokens | One scoped `<style>` in `page-style.tsx`, keyed on `textarea[data-mc-field][data-mc-field]` |
| No Card or Section container | A `div[data-mc-box]` with a 1px `--ui-stroke-secondary` border and radius 6 (`s.sectionBox`); rows `div[data-mc-row]` separated by `--ui-stroke-tertiary` |
| No Tooltip | The native `title` attribute (chips, the ⋯ trigger) |
| No split button | Two separate buttons (Send & resume, Send note), plus the ⋯ `DropdownMenu` for Resume without reply (design D1) |

## Report markdown (render-report-markdown)

`node scripts/visual/markdown.mjs` (set `PLAYWRIGHT_CHROMIUM_PATH` if there is no Playwright Chromium) opens the harness scenario `markdown` (frame3 plus two reports: the real 2026-12-04 Daily Executive Briefing and a sample with every construct, a wide table, a long code line and hostile input), at desktop and 390 px, dark. It asserts the structure, that hostile input is inert and that nothing scrolls sideways except the wide table and the code block inside their own boxes, and writes `markdown/{briefing,sample}-{desktop,mobile}.png`. Pass `--base 378e2df` to `desktop-diff.mjs`: the default base `efbbdb0` is no longer on main. The live-fallback shots differ by 1 px even when the base bundle is compared with itself (pre-existing).

## Phone sheet actions (add-phone-sheets, follow-up 7)

`npm run build && node scripts/visual/phone-actions.mjs` (set `PLAYWRIGHT_CHROMIUM_PATH` if there is no Playwright Chromium) opens the harness scenario `actions` and writes `phone-sheets/a01`-`c02` plus `phone-actions-report.json`: a blocked Decision with the reply empty and filled, a Decision with four long options, Approval, Review, Failed and a very long body (top, scrolled, reply grown) at 390 px; the long body and four options at 360 and 430 px; the long body in landscape (844 x 390, top and scrolled). The script fails if any button of the pinned area or footer is under 44 px or the pinned area is missing. These are harness captures (fake host), not a device.

