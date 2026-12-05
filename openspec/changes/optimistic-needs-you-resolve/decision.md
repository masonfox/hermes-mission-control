# Decision

- 2026-12-05: proceed. Optimistic removal is the right fix: the delay is the post-write re-read, which must stay
  (it is what keeps stale reads out); hiding during it is purely a view concern.
- Reuse the in-flight registry as the overlay (its lifetime is already "until a post-write read is published") rather
  than a second store that would have to be kept in step with it.

## Assumptions (no questions asked, per brief)
- **Send note is not hidden** although the brief lists it: it only comments, the card stays blocked on the same
  event, so the post-write read would bring it back (a flicker the brief forbids). It keeps today's sending state.
- **Confirmation becomes a toast.** The resulting-status message lived on the row; with the row gone it is toasted on
  success (the correction replaces it when the returned status differs). Without it the click gives no feedback.
- **Approvals (Allow/Deny) included** via a second reconciler over the gateway read, same guarantees as cards.
- Snooze is untouched (already optimistic via the state writer).
- Version 0.4.2 (patch: a UX fix), following the 0.4.1 convention.
