# Design

## Overlay = the in-flight registry
The plugin-level in-flight registry (`createInflight`) already lives exactly as long as the overlay must: from the
click until the write has settled *and* a summary read that started after it has been published (`reconcileSummary`).
It survives page remounts. So the overlay is a flag on its entries, not a second store:

- `InflightEntry.hidden: boolean` — set at `add` for resolving actions, cleared by `inflight.reveal(id)` on failure.
- `buildPage({ hidden })` drops Needs-you items whose key is hidden *before* anything is derived from the list
  (VMs, empty state, headline, badge, totals' "waiting on you", oldest wait). `model.classified` stays the
  unfiltered board read, because the draft-restore and failure bookkeeping in the page key off the card's current
  event and must still see a hidden card.
- The closed-page badge (plugin.tsx) passes the same hidden set.

## Stale reads cannot resurrect
- A summary poll that started before the write and lands while it is out: the item is hidden by the overlay.
- One still running when the write settles: `reconcileSummary` cancels it (`revert: false`) and reads afresh.
- The entry is removed only after the reconciler published a post-write read, i.e. in the same tick the item is
  absent from the cache (or present again for a real reason: a new block event).

## Rollback
`failed` calls `inflight.reveal(id)` first, then the unchanged failure handling (toasts, draft restore, Retry resume),
then reconciles as before. The item reappears with its failure bar; controls stay disabled until the re-read lands
(unchanged).

## Approvals
Allow / Deny now go through `ctl.respondApproval(vm, choice)`: it adds a hidden in-flight entry, writes, and on settle
runs a gateway reconciler (`createReconciler` over `KEYS.gateway`) before removing the entry; on failure it reveals
first and toasts `respondFailed` as today.

## Sheet
No change to the sheet logic: `send` already advances or closes the sheet; the sheet's row list comes from
`model.needsYou`, which now drops the item in the same render, so `resolveSheet` hands over to the neighbour or the
sheet closes (`sheetGone`) and the empty state shows.

## Confirmation
The resulting-status message used to sit on the row; with the row hidden it is toasted (`success`) when the write
succeeds, or the correction text (`info`) when the returned status contradicts it.
