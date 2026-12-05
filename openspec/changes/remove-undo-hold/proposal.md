# Remove the 10-second hold on Needs-you actions

## Why
Mason decided the 10-second undo hold is not necessary. Holding every write for 10 seconds delays work and adds a queue, a flush-on-leave path and an Undo control for a safety net he does not want.

## What changes
- Every Needs-you card write (decisions, reviews, Approve/Allow/Deny, Accept/Request changes, Send & resume, Send note, Resume without reply, Retry resume) is sent on click.
- Removed: `src/core/undo.ts` queue (`UNDO_MS`, `createUndoRunner`), the Undo button, the "You can undo for 10 seconds." note, the "sending in 10 seconds" text, and flush on page leave.
- Kept: the in-flight guard (`createInflight`, now `src/core/inflight.ts`), which disables controls and ignores a second activation, the in-progress "sending…" state, the resulting-status message, failure/partial-failure/409 handling with draft restore, and the backend's "card is still blocked on the expected event" re-check.
- Docs: the `needs-you-queue` deltas of `add-mission-control-page` and `revise-mission-control-ui` no longer carry the Ten-second undo requirement; README and design notes updated.

## Non-goals
- A re-block verb. Out of scope.
- Backend changes. `dashboard/` is untouched.

## Impact
Behavior change on every Needs-you action: a mistaken click now writes immediately. Mitigation is unchanged: re-blocking stays a bot or CLI action.
