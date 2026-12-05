# Optimistic removal of resolved Needs-you items

## Why
After an action from a Needs-you card (most visibly from the phone sheet on the only card) the sheet closes but the
item stays in the list for several seconds, until the post-write summary read lands. The queue looks like the
action did nothing.

## What changes
- An action that resolves the item hides it from Needs you at the click, on desktop and phone, in the same render
  that closes or advances the sheet: decisions (option buttons, Approve with note, the collapsed row's main action,
  the `a` shortcut), review Accept / Request changes, Send & resume, Resume without reply, Retry resume, and
  approval Allow / Deny.
- The hidden item stays hidden until a read that started after the write settled has been published (the existing
  post-write reconciler; approvals get the same reconciler over the gateway read). A poll that started before the
  write can therefore not bring it back, and there is no flicker when it lands.
- A failed write puts the item back at once and reports it exactly as today (failure / partial-failure / 409 toasts,
  draft restore, Retry resume).
- A successful hidden write confirms with its resulting-status message as a toast ("Keep both · librarian will
  resume"), since the row that used to carry it is gone; a returned status that contradicts the prediction replaces
  it (the existing correction).
- Hiding applies before counts: badge, headline, empty state and "waiting on you" all see the item as gone, so
  acting on the only item shows the empty state at once.

## Non-goals
- Send note: a comment only, the card stays blocked on the same event and stays in Needs you. It is not hidden.
- Snooze (already optimistic through the state writer), backend changes, latency of the write itself (a sibling
  change).

## Impact
`src/core/inflight.ts` (a `hidden` flag), `src/core/page-model.ts` (a `hidden` input), `src/ui/page.tsx` (send path),
`src/ui/needs-you.tsx` (approval responds through the page), `src/plugin.tsx` (gateway reconciler, closed-page badge).
