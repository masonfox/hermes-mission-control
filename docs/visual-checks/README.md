# Visual checks (revise-mission-control-ui, tasks 4 and 7)

`npm run visual` renders the **committed** `desktop/plugin.js` in the local fixture harness (`scripts/harness/`)
with headless Chromium (playwright-core), with no network and no Hermes login. It runs three steps:

1. `scripts/visual/render-frames.mjs` renders design frames 1, 3 and 5 from `docs/design/Mission Control — Design Directions.pdf` with pdf.js into `design/frame-{1,3,5}.png`. This runs only when an output is missing, or with `npm run visual -- --frames`. The output is byte-identical across runs.
2. `scripts/visual/capture.mjs` captures the built page into `built/frame-{1,3,5}.png`. It composes `frame-{1,3,5}-side-by-side.png` (design left, built right) and writes `live-fallback-{dark,light,skin}.png`.
3. `scripts/visual/contrast.mjs` measures the reply field in dark, light and the preset skin. It exits non-zero on a miss.

The browser comes from `PLAYWRIGHT_CHROMIUM_PATH`, or else the newest `chromium-*` in the Playwright cache. Chromium runs with its sandbox on; set `MC_VISUAL_NO_SANDBOX=1` to turn it off only on a host that cannot run it (some containers, root on Linux). Every request outside the script's own 127.0.0.1 server (exact origin, port included) is aborted. React for the harness is vendored under `scripts/harness/vendor/`.

The harness replaces only the Hermes SDK (`scripts/harness/sdk-stub.js`). Its UI-kit stand-ins use the same `--ui-*` variables, and `harness.css` carries the real Hermes v0.23.6 `.desktop-input-chrome` rules. Those rules were copied from `apps/desktop/src/styles.css` at a6d60ed (tag v0.23.6), with the ring and card colors resolved from the nous dark, nous light and solarized presets. The page code is the real bundle.

## Files

| File | Scenario | What it shows |
|---|---|---|
| `frame-1-side-by-side.png` | `frame1`, desktop, dark, `open=t_3b3fb006` | Frame 1: dense collapsed rows (tag column, bold title with dim id, meta line with `Rec:`, right-aligned main action and the ⋯ menu on blocked cards), one expanded two-column item with the "librarian recommends" panel, section headers with icons, aligned In flight and Reports columns |
| `frame-3-side-by-side.png` | `frame3`, desktop, dark | Frame 3: healthy, "Nothing needs you", calm empty state |
| `frame-5-side-by-side.png` | `frame1`, phone width, dark, expanded | Frame 5: phone stacking (tag, bot and wait on line 1; title; meta; actions left-aligned), recommends panel first |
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

**Frame 5**

- The ⋯ menu sits beside the main action rather than in the top-right corner, because the actions row is the one place both fit at 400 px.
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
