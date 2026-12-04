# Reports modal: acceptance evidence (built plugin)

Run: `PLAYWRIGHT_CHROMIUM_PATH=<chrome> node scripts/visual/reports.mjs` (Chromium, drives the real `desktop/plugin.js`; screenshots and
`results.json` in docs/visual-checks/reports/). Unit/page tests: `tests/ts/report-groups.test.ts`, `tests/ts/reports-page.test.ts`.

| AC | Evidence |
|---|---|
| 1, 2, 3, 5 | report-groups.test.ts; reports.mjs AC1/2/3/5 (desktop + 390); list-desktop.png, list-mobile.png |
| 4, 21 | NOT MET by design (Q3: failed-run treatment deferred to a follow-up card) |
| 6, 7 | reports.mjs AC6, AC7; loading-list-desktop.png, empty-desktop.png |
| 8, 9, 10, 11, 12 | reports.mjs AC8-AC12 (Enter opens, Esc, Back, focus return, Tab trap, scroll lock, sizes); reports-page.test.ts; modal-desktop.png, modal-mobile.png |
| 13-18 | reports.mjs AC13-AC18, Q9; reports-page.test.ts; rail-switch-*.png, many-runs-desktop.png, runs-sheet-*.png, single-run-*.png |
| 19, 20 | reports.mjs AC19/20; reports-page.test.ts; long-report-*.png, wide-table-*.png |
| 22, 23, 24, 25 | reports.mjs + reports-page.test.ts; loading-desktop.png, preview-only-desktop.png, running-desktop.png |
| 26 | report-groups.test.ts (parse/resolve), reports-page.test.ts, reports.mjs AC26 |
| 27 | ac27-proof/ (real react-router 8.4.0 HashRouter + the real host route table): cold load + 3 reloads stay put; control without the fix is bounced. Not run live (needs login). |
| 28 | reports.mjs AC28 (roles/labels). axe-core: 0 violations except `color-contrast` on text-tertiary (Q10 keeps that token) in light/skin themes and one dark list span. |
| 29, 30, 32 | reports.mjs AC29/30/32 PASS |
| 31 | `node scripts/visual/desktop-diff.mjs --base 7570503 --above-reports`: 0 differing pixels (Needs you + In flight; a flaky 51/99-pixel run appears 1 in ~3 from raster nondeterminism, passes on rerun) |

Intentional deviations from the prototype: query-string deep link (host router); table wrapper is a focusable region; row accessible name is its visible content.
