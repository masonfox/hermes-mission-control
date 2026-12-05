## 1. Core
- [x] 1.1 `core/sheet.ts` (resolve, step, advance), `core/bot-order.ts` (urgency, quiet idle), `isAged`, `formatSpan` / `formatRelativeNext`.
- [x] 1.2 Page model: `aged`, `oldestWait`, bot `urgency` / `quietIdle`, running `elapsed`, relative job and cron next, `nextAbs` / `cronTitle`.

## 2. UI
- [x] 2.1 `ui/sheet.tsx` shell (helpers moved out of the report viewer), `NeedsYouSheet`, `BotSheet`, page wiring (history, inert, scroll lock, focus return).
- [x] 2.2 Age tint and "oldest" header; urgency order, quiet line, running line, relative next with tooltips.
- [x] 2.3 i18n strings (en).

## 3. Tests and checks
- [x] 3.1 `tests/ts/phone-sheets.test.ts`; update the phone expansion tests that now open a sheet.
- [x] 3.2 Harness scenario `sheets` and `scripts/visual/phone-sheets.mjs` captures at 390 px.

## 4. Ship
- [x] 4.1 Biome, tsc, Node tests, pytest, bundle rebuilt; version 0.4.0; README changelog.

## 5. Follow-up: quiet phone rows
- [x] 5.1 Remove the main action and ⋯ from phone Needs-you rows (`PhoneActions` removed); parity checked, every action is in the sheet.
- [x] 5.2 Tests (`needs-you-page`, `mobile-polish`), `capture.mjs` row checks, re-captured `01-list-age-urgency.png` (harness capture at 390 px, not a device).
