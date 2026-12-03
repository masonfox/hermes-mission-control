# Mission Control — Round 2 Design Prompt

Thanks for round 1. We're going with **Triage queue** as the base and borrowing a few pieces from the other two. Please produce **one refined direction**, keeping the same dark Hermes styling (theme variables, Hermes component kit, codicons, no hard-coded colors) and the same sample data as round 1, except where noted below.

## Keep from Triage
- Single-column page: Needs you → In flight → Reports.
- The "Since you were here at 7:02 AM" delta line.
- Search, "All bots" filter, keyboard footer.
- The same layout on phone, just narrower (no switching to tabs).

## Borrow
1. **Briefing's headline sentence** at the top of the page, above Needs you. Examples:
   - Busy: "4 things need you. Librarian is waiting on 3. Everything else is moving."
   - Healthy: "Nothing needs you. 3 cards finished since 7:02 AM."
   - Something broken: "Nothing needs you, but ops infra scout has failed twice."
   It is built from a template, not written by AI, so keep the phrasing simple and predictable.
2. **Briefing's two-column expanded decision**: the question, context and reply on the left; a shaded "<Bot> recommends" panel on the right with the main action, Snooze, and the 10-second undo note. On phone, stack the two halves (recommendation and Approve first, reply below).
3. **Cockpit's board totals** as a small dim line in the In-flight header: "6 blocked · 4 todo · 2 scheduled · 101 done".

## Fix
1. **Failures leave Needs you unless they need Mason.** While the chief of staff is retrying, a failure is a quiet health note on that bot's In-flight row (e.g. a small red dot plus "infra scout failed 11:00 · retrying"). It only moves to Needs you, as a "Failed" item with an action, once the retry has also failed. Show both states.
2. **One event, one home.** The ops scout failure appears once. In Reports, show that run as a plain row with no "see Needs you" cross-reference.
3. **Reply box starts empty**, with the placeholder "Reply to librarian…". Actions: **Approve** (main), **Approve with note** (uses the reply text), **Snooze ▾**, **Open thread →**. Send appears only once text is typed.
4. **Consistent actions.** One main action per item type, styled the same everywhere:
   - Decision → Approve
   - Approval → Allow / Deny
   - Review → Accept / Request changes
   - Failed (after the retry failed) → Open thread
   Labels only; no bare ✓ icons.
5. **Counts appear twice at most**: the sidebar nav badge and the headline. Drop the repeated section pills and stat cards.
6. **Titles wrap to two lines** on phone and desktop, never cut off with "…". The card id stays at the end, smaller and dimmer: "Card title (t_3b3fb006)". It must stay visible and searchable.
7. **Visible keyboard focus**: show which row j/k has selected (a subtle highlight or left bar).
8. **Clear unread state for Reports**: a bold title plus the dot, not the dot alone.
9. **Link, don't point.** "Idle, blocked on your decisions above" becomes "Idle · 3 waiting on you", and clicking it filters Needs you to librarian.
10. **Amber means one thing only**: "waiting too long" (stale, over 48h). Use a different treatment for "waiting on you" in the bot row (e.g. the accent color).

## Frames to produce
1. **Desktop, busy**: the decision expanded, the scout failure showing as a quiet health note under ops.
2. **Desktop, busy, retry failed**: the scout failure now in Needs you as a Failed item.
3. **Desktop, healthy**: nothing needs Mason. The headline says so, In flight is collapsed, and Reports are visible. It should feel calm and finished, not empty.
4. **Desktop, a report opened**: the Daily Executive Briefing open in place, or shown as where it goes, with a reply box to continue the conversation with the bot that wrote it ("dig into item 3").
5. **Phone, busy**: the headline, the stacked expanded decision, and the rest of Needs you.
6. **Phone, healthy.**

## Sample data changes
- Fill in the ops running card's id: "Migrate Honcho DB backup to NAS snapshot (t_8e41c2a0)" (placeholder id).
- Keep "Check for a natural upcoming ingest and capture before/after staging trace (t_01c3db15)" as a **Decision**, not an Approval: "Run the trace on the next ingest, or wait for Saturday's batch?", with the recommendation "Next ingest."
- Add one **Review** item so the Accept / Request changes pattern is shown: "Book ingest watcher: switch to event trigger (t_5d2a9f17)" from dev, waiting 4h, recommended Accept (placeholder id).
