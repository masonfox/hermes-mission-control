# Spec Delta

## Purpose
Follow up on asks that have reached Mason and gone quiet, deterministically and sparingly, without an LLM and without a second channel.

## ADDED Requirements

### Requirement: Deterministic evaluation
The ladder SHALL be a pure function of the current asks, their block event ids and times, the ledger, the config and the clock. It SHALL make no model call and no network call during evaluation.

#### Scenario: Same inputs, same actions
- **WHEN** evaluation runs twice on identical inputs
- **THEN** the returned actions are identical

### Requirement: Rungs
An ask is a card in `blocked` with kind needs_input or capability, or a card in `review`. Per ask (keyed by its block event id) the ladder SHALL: show it only in the Needs-you lane while its age is under 8 hours; push once at 30 minutes or more if the card holds at least one open descendant (root-blocker-grouping); push once at 8 hours or more if no push has been sent for it; then include it in one digest push per local day at 09:00 while it is still open. Defaults SHALL be configurable.

#### Scenario: Young ask
- **WHEN** an ask is 3 hours old and holds no cards
- **THEN** no push is sent

#### Scenario: Ask that holds cards
- **WHEN** an ask is 35 minutes old and holds 2 open descendants
- **THEN** one push is sent saying it is holding back 2 cards, and no second push is sent for the same ask at 8 hours

#### Scenario: Grace period
- **WHEN** an ask holds cards but is 10 minutes old
- **THEN** no push is sent yet

#### Scenario: Slow ask
- **WHEN** an ask holding no cards reaches 8 hours
- **THEN** one push is sent

#### Scenario: Daily digest
- **WHEN** it is 09:00 local, three roots are open and each has had its push
- **THEN** one digest push lists the roots grouped by root blocker, never one push per card

#### Scenario: Digest never repeats a day
- **WHEN** the runner evaluates twice on the same local day after 09:00
- **THEN** only one digest is sent

### Requirement: Stop conditions
The ladder SHALL send nothing further for an ask once the card leaves `blocked` and `review`, is answered through Mission Control, or is archived. A snoozed ask SHALL send nothing until its snooze ends. A re-block SHALL be a new ask with a fresh ladder.

#### Scenario: Answered
- **WHEN** Mason answers an ask in Mission Control after the 8-hour push
- **THEN** the next evaluation produces no action for it and the digest omits it

#### Scenario: Re-block
- **WHEN** a card is unblocked and blocks again
- **THEN** the new block starts at rung 0

### Requirement: Limits
The ladder SHALL send at most 3 non-digest pushes per local day, SHALL defer a push that falls due between 22:00 and 07:00 to 07:00, and SHALL send each rung at most once per ask even when a send fails and is retried.

#### Scenario: Quiet hours
- **WHEN** an ask reaches 8 hours at 23:30
- **THEN** its push is sent at 07:00

#### Scenario: Daily cap
- **WHEN** a fourth non-digest push is due on the same local day
- **THEN** it is folded into the next digest instead

### Requirement: Delivery adapter
Pushes SHALL go through a `PushAdapter` that sends type, title, body, `thread_id` and `session_id` to `hermes-push`. The `session_id` SHALL be the ask card's own run session and `thread_id` SHALL be the root blocker id. The adapter SHALL NOT claim a deep link into Mission Control: the iOS payload has no URL field. A failed or unconfigured send SHALL be logged, retried up to 3 times, then recorded `send_failed` and shown in the Mission Control health line. It SHALL NOT affect the Needs-you lane.

#### Scenario: Tap target
- **WHEN** a push is sent for an ask
- **THEN** its `session_id` is the session of the run that wrote the ask, and its `thread_id` is the root blocker's card id

#### Scenario: Push unavailable
- **WHEN** `hermes-push` is not loaded or has no registered device
- **THEN** the adapter records `send_failed`, the health line shows push degraded, and the Needs-you lane is unchanged

### Requirement: Clock source
The runner SHALL be driven by `on_kanban_dispatch_tick`. If that hook is not observed within 10 minutes of a running dispatcher, the health line SHALL report the ladder degraded. A fallback timer thread MAY be used if the spike shows the tick hook does not fire in a process that loads the plugin.

#### Scenario: Tick stops
- **WHEN** no tick is recorded for 10 minutes while a card is running
- **THEN** `health.ladder` is `degraded` with the reason "no dispatch tick"

### Requirement: Kill switch and ledger
`config.json` `reminders.enabled` false SHALL make the runner return before evaluation. The ledger SHALL be written atomically under a lock, written before each send, bounded in size, and pruned after 30 days.

#### Scenario: Disabled
- **WHEN** `reminders.enabled` is false
- **THEN** no push is sent and no ledger row is written
