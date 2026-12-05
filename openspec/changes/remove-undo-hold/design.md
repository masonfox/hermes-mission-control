# Design

- `createInflight` moves to `src/core/inflight.ts`. The page sends through `send(itemKey, action, label, message)`: if `inflight.has(itemKey, eventId)` it returns (double-click sends once), otherwise it records the label and status message and calls the existing `sendCardWrite`, which adds the in-flight entry synchronously, performs the write, and on settle re-reads the summary and clears the entry and the status.
- `PendingBar` shows "<label> · sending…" with the resulting-status message beside it while the write is out. No Undo.
- Renames for clarity: `hold*` -> `send*`, `HeldAction` -> `CardAction`, `*HeldText` -> `*StatusText`, i18n `held*` -> `status*`.
- Page-leave handlers keep only the last-visit update; there is nothing queued to flush.
- Failure handling is unchanged: no-write failures and 409s restore the typed text (into an empty box, for the same event), a failed unblock after the comment offers Retry resume, which now sends at once.
