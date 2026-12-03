# Recorded visual checks (tasks 6.6, 7.2; proposal DONE MEANS 5)

Rendered on 2026-12-03 from the committed `desktop/plugin.js` in the standalone harness (`npm run harness`,
then `http://127.0.0.1:4317/?scenario=busy|healthy|degraded&theme=dark|light|skin&w=desktop|phone&keys=…`)
with headless Chrome. The harness replaces only the Hermes SDK (`scripts/harness/sdk-stub.js`: host, query
client, and UI-kit stand-ins styled with the same `--ui-*` variables); the page code is the real bundle. A
spot check inside the real Hermes Desktop/Webapp (real UI kit, real skins) is part of build tasks 7.4/7.6.

| File | What it shows |
|---|---|
| `busy-{dark,light,skin}-desktop-focus-expanded.png` | `keys=j,j,Enter,j`: an expanded either/or decision (tint + rotated chevron, no bar) and a separate keyboard-focused row (left accent bar + ring 2 px outside); two-column expanded decision with "<Bot> recommends", one button per option with the recommended one filled; stale amber only on >48 h waits; nav label "Mission Control · 9" |
| `busy-{dark,light,skin}-phone-focus-expanded.png` | Same at 400 px (`viewport.narrow`): one column, recommendation and actions stacked above the reply box, titles wrap with the id at the end |
| `healthy-skin-desktop.png` | Calm "Nothing needs you", In flight collapsed to one line per bot, plain nav label, custom skin recolours everything |
| `degraded-dark-desktop.png` | Librarian gateway down + ops `jobs.json` unreadable + corrupt state: headline names the missing sources instead of "Nothing needs you", "unavailable" / "job state unavailable" / "saved state unreadable" labels, since-line omitted |
| `fallback-card-open-light-desktop.png` | Free-text (no ask block) card expanded: question, full reason, empty reply box, Open thread, no decision buttons |

## Six mockup fixes

| # | Fix | Named automated test (`tests/ts/view-model.test.ts`) | Recorded check |
|---|---|---|---|
| 1 | One button per option, recommended filled; Approve only for yes/no | "mockup fix 1: one button per option, recommended filled, Approve only for yes/no" | busy-*-focus-expanded |
| 2 | Totals split; never bare "blocked"; waiting-on-you == Needs-you card count | "mockup fix 2: totals split, never bare 'blocked', waiting-on-you == Needs-you card count" | In-flight header in every busy/healthy shot |
| 3 | Report reply box empty with placeholder | "mockup fix 3: report reply box starts empty with placeholder only" | fallback-card-open (same reply component) |
| 4 | "Approve with note" gated on typed text, stated in the UI | "mockup fix 4: Approve with note gated on typed text with helper text" | (yes/no decision; logic test) |
| 5 | Focus (bar + ring) vs expanded (tint + chevron) | "mockup fix 5: focus and expanded treatments differ" | busy-*-focus-expanded (both states on screen) |
| 6 | One 12-hour time format | "mockup fix 6: one 12-hour time format everywhere" (+ property test in `time.test.ts`) | every shot (7:02 AM, Fri 7:48 AM, …) |
