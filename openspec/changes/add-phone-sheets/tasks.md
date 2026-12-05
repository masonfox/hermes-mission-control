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

## 6. Follow-up: color-coded type pills
- [x] 6.1 `PILL_TOKEN` map and `pillStyle(kind, phone)` in `ui/styles.ts`; used by list rows, the phone sheet header and Snoozed rows (the Snoozed row now renders a real pill).
- [x] 6.2 `tests/ts/pill-colors.test.ts`; `needs-you-page` phone tag test updated (Decision is accent, no longer tertiary).
- [x] 6.3 Harness scenario `pills` (all five kinds) and `scripts/visual/pill-colors.mjs` (screenshots plus measured contrast, fails under 4.5:1); captures `06`-`08` under `docs/visual-checks/phone-sheets/` (harness captures, not a device).

## 7. Follow-up: phone sheet actions for the extra space
- [x] 7.1 Spacing system (`sp`) and phone-sheet styles (`ps`) in `ui/styles.ts`; `PhoneSheet` takes a pinned `actions` slot (grid row between body and footer, safe-area aware); footer targets 44 px on the 16 px margins.
- [x] 7.2 Panels render `body` / `actions` parts on the phone from the same state and sends (`DecisionPanel`, `ReviewPanel`, `ApprovalPanel`, `ClarifyPanel`, `FailedPanel`); `PhoneChoice`, `PhoneSecondary`, `ResumeWithoutReply`; full body (`Body` unclamped on phone); auto-growing `ReplyBox`.
- [x] 7.3 Page CSS: legible disabled state and 44 px floor in the pinned area; landscape flows as one scrolling column.
- [x] 7.4 `tests/ts/phone-actions.test.ts`; `needs-you-page` parity test now expects the visible Resume without reply button.
- [x] 7.5 Harness scenario `actions`, `scripts/visual/phone-actions.mjs` (measures targets and pinning; fails under 44 px), captures `a01`-`c02` under `docs/visual-checks/phone-sheets/` (harness captures, not a device).

