## 1. Code
- [x] 1.1 Delete the undo queue; keep the in-flight guard as `src/core/inflight.ts`.
- [x] 1.2 Send on click through `send`; drop Undo UI, undo note, hold text, flush on leave.
- [x] 1.3 Rename hold/held identifiers and i18n keys; remove dead strings.

## 2. Tests
- [x] 2.1 Remove hold-only tests; assert write on click, no Undo control, exactly-once on double click, 409 and failure paths, immediate Retry.

## 3. Docs
- [x] 3.1 This change, the two older needs-you-queue deltas, README, design notes.

## 4. Verify and ship
- [x] 4.1 Biome, tsc, Node tests, pytest, `hermes plugins validate`, bundle rebuilt; version bump 0.3.7.
