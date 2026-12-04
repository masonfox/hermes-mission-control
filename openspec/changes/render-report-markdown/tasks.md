# Tasks: render-report-markdown

## 1. Renderer
- [x] 1.1 Add `marked` 18.4.0 (exact pin). `src/ui/markdown.tsx`: tokens to React elements, no HTML injection, URL allow-list, images as links.
- [x] 1.2 Scoped styles in `PAGE_CSS` (theme variables only; tables and code scroll inside their box).
- [x] 1.3 Use it for the full text and for the preview fallback in `src/ui/reports.tsx`; `minmax(0, 1fr)` column and `min-width: 0` so wide content cannot widen the page.
- [x] 1.4 Allow the `marked` import in `src/ui/markdown.tsx` in the data-allowlist guard test. Rebuild `desktop/plugin.js`.

## 2. Verification
- [x] 2.1 `tests/ts/markdown.test.ts`: every construct, task list, table, fenced code, hostile input, URL allow-list.
- [x] 2.2 Harness scenario `markdown` (real 2026-12-04 briefing + a sample covering every construct, a wide table, a long code line and hostile input) and `scripts/visual/markdown.mjs` (structure and no-overflow assertions, screenshots in `docs/visual-checks/markdown/`, desktop and 390 px).
- [x] 2.3 `npm run check` (lint, typecheck, tests, bundle guard) passes; desktop-diff shows no change on frames 1 and 3.
