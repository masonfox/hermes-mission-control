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

## Multi-review (2026-12-05)
Codex reviewers x5 (correctness, security, tests, maintainability, spec), Codex verifier, Claude fixer; 3 rounds.
13 findings -> 8 deduped; 7 fixed (`fix(review): ...` commits), 1 deferred. Human-judgment items decided by the
coordinator (no questions, per brief):
- **spec-1 -> fixed.** The delta now MODIFIES "Immediate send": the in-progress row state applies to writes that
  leave the item listed (Send note) and to a failed write's item until the re-read; resolving writes confirm with a
  toast. Note: `openspec archive` would refuse the MODIFIED block until the earlier needs-you-queue deltas are
  archived into `openspec/specs/` (none are yet); archive in order.
- **correctness-3 + security-1 -> deferred.** Approval item keys (`profile:session:request`) carry no connection
  and are not delimiter-safe. Pre-existing on main (list dedupe, snooze keys, sheet anchors); the overlay inherits
  the row identity, so an in-flight answer can briefly hide a distinct approval that collides with it (only with two
  connections sharing a profile name, or colon-bearing ids). Follow-up: one connection-aware approval identity for
  list, snooze (with a compat shim for stored keys), sheet and overlay.
