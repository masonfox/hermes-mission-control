# Decision record: improve-blocked-card-workflow (proposal)

Date: 2026-12-04. Branch `blocked-card-workflow`, base `main` at 378e2df. Proposal-only; no code changed, nothing deployed, no live Hermes config touched.

## Review status

This was a scoping card (t_cb6f2cd2), so there was no Orca worktree and no second reviewer. The proposal was written and checked against the ask by one author (the dev bot). It has NOT had an independent joint review. Disposition: **escalate to Mason for review before any build**, which is what the card asked for. `openspec validate improve-blocked-card-workflow` passes.

## Decisions taken from the ask (not re-opened)

- MC is the home for the hook and the ladder. Delivery is `hermes-push`. No Telegram. No core patch; plugin hooks only. The ask-block format stays; Kanban Empowered is not adopted (t_27bdbad3).

## Decisions I made, with the reason

| # | Decision | Reason |
|---|---|---|
| 1 | Item 4 rescoped: tighten the existing monitor gate instead of adding a tick-hook check. | Phase 0 found the gate already exists (17 of 37 ticks suppressed). The remaining waste is bucket-crossing and departure wakes. |
| 2 | Grace period of 30 min on the "holds cards" push. | Without it 15 of 37 human blocks (40%) would push at once, and the median block resolves in 16 min. |
| 3 | Veto key is `(task_id, run_id)`. | One veto per run avoids loops and a new run gets a fresh chance. A veto writes no `blocked` event, so the loop detector is unaffected. |
| 4 | A `dependency` block with no open parent is validated as `needs_input`. | Core re-kinds it the same way, so without this it would skip validation. |
| 5 | Delivery: option B (a send route in hermes-push) plus option A (tap opens the ask's own session). No MC deep link is promised. | The push payload has no URL field and the app opens sessions only. |
| 6 | Quiet hours 22:00-07:00 and a 3-per-day cap. | My addition; one config flag each to remove. |

## Findings that change the plan

- MC is enabled only in the default profile; dev, ops and librarian workers would not run the validation hook. Enabling it is Mason's live-config step at rollout.
- hermes-push has no send API and no URL field (design §Baseline).
- Unverified until spikes: that `pre_tool_call` fires in kanban workers (1.1), that `on_kanban_dispatch_tick` fires where MC loads (3.1), and that the gateway accepts custom types (3.2).

## Open questions for Mason

1. Confirm item 4 as rescoped, or ask for the tick-hook version.
2. Who controls the iOS app and push gateway (a true MC deep link needs both)?
3. OK to enable MC in the dev, ops and librarian profiles at deploy time?

Mason's answers go below this line.
