# Spec Delta

## Purpose
The Needs you section: the decision-ready queue of items that are waiting specifically on Mason, with one consistent main action per item type, and nothing that another bot or the clock can resolve.

## ADDED Requirements

### Requirement: Inclusion rule
An item SHALL appear in Needs you if and only if it is: a card in blocked status whose block kind is needs_input, capability, or absent (all of these wait on a person); a card in review status; a pending approval or clarify prompt; or a failed job at the failure threshold. Every other card MUST NOT appear, including dependency, transient, and scheduled waits and any card that is neither blocked nor in review.

#### Scenario: Needs-input card
- **WHEN** a card is blocked with kind needs_input
- **THEN** it appears as a Decision item

#### Scenario: Capability block
- **WHEN** a card is blocked with kind capability (for example, Mason must run commands or grant access)
- **THEN** it appears as a Decision item in the fallback form, with the reason, a reply box, and "Open thread", and no decision buttons unless its reason carries an ask block

#### Scenario: Untyped (legacy) block
- **WHEN** a card is blocked and has no block kind
- **THEN** it appears as a Decision item in the fallback form (question from the first sentence of the reason, reply box, "Open thread", no buttons)

#### Scenario: Dependency or transient block
- **WHEN** a card is blocked with kind dependency or transient, or waits on a parent card or a future time
- **THEN** it does not appear in Needs you

#### Scenario: Stale kind on a non-blocked card
- **WHEN** a card has a block kind of needs_input but its status is todo
- **THEN** it does not appear in Needs you (status decides; kind alone does not)

#### Scenario: Review card
- **WHEN** a card is in review status
- **THEN** it appears as a Review item

### Requirement: One home per event
Each event SHALL appear in exactly one place on the page. An item in Needs you MUST NOT also appear as a note in In flight or as a row in Reports, and the same card MUST NOT appear twice in Needs you.

#### Scenario: Card is both blocked and in a bot's counts
- **WHEN** a card is listed in Needs you
- **THEN** it is excluded from that bot's active-card lines and counted once, as "waiting on you", in the bot row

### Requirement: Item types and main actions
Each item SHALL show its type tag, title in the card-naming form, bot, wait time, the question or ask, and the bot's recommendation when one exists. The main action SHALL be consistent: Decision uses option buttons or Approve (yes/no only); Approval uses Allow and Deny; Review uses Accept and Request changes; Failed uses Open thread. Actions SHALL be text labels, never bare icons.

#### Scenario: Review item
- **WHEN** a Review item renders
- **THEN** it offers "Accept" (filled when recommended) and "Request changes"

#### Scenario: Approval item
- **WHEN** a pending approval renders
- **THEN** it offers "Allow" and "Deny" and shows the redacted command or request as supplied by the gateway

### Requirement: Either/or decisions use one button per option
When a Decision carries two or more options, the item SHALL show one button per option labeled with the option text, with the recommended option filled and the others outlined. "Approve" SHALL be shown only for yes/no questions.

#### Scenario: Merge or keep both
- **WHEN** a decision offers "Keep both" (recommended) and "Merge editions"
- **THEN** two buttons appear, "Keep both" filled and "Merge editions" outlined, and no "Approve" button appears

#### Scenario: Yes/no question
- **WHEN** a decision is a yes/no question with a recommendation of yes
- **THEN** it shows "Approve" (filled) and "Decline"

#### Scenario: No options known
- **WHEN** a Decision has no parsable ask
- **THEN** it shows the reason text, a reply box, and "Open thread", and no decision buttons

### Requirement: Reply box and note gating
The reply box SHALL start empty with only the placeholder "Reply to <bot>…". "Approve with note" SHALL be disabled until the box contains non-whitespace text, and the interface SHALL say so (helper text "Type a note to enable"). A Send action SHALL appear only once text is typed, and typed text SHALL be attached to whichever option is chosen.

#### Scenario: Send on a card with no buttons
- **WHEN** Mason types text on a fallback card and presses Send
- **THEN** it is added as a comment, and the card is neither decided nor unblocked

#### Scenario: Either/or decision
- **WHEN** the ask is not yes/no
- **THEN** the note is attached to the chosen option, and "Approve with note" appears only for a yes/no ask

#### Scenario: Empty box
- **WHEN** a decision is expanded and nothing has been typed
- **THEN** the box shows only the placeholder, "Approve with note" is disabled with its helper text, and Send is not shown

#### Scenario: Note typed
- **WHEN** Mason types "ok, but keep the audiobook edition separate"
- **THEN** "Approve with note" and Send become enabled and the note is recorded with the decision

### Requirement: Ten-second undo
A decision or review action SHALL be held for 10 seconds before it is sent, with an undo control, and SHALL be sent exactly once. The expanded panel SHALL state "You can undo for 10 seconds after approving."

#### Scenario: Undo
- **WHEN** Mason approves and then clicks Undo within 10 seconds
- **THEN** nothing is written to the card and the item returns to its prior state

#### Scenario: Page closed during the window
- **WHEN** Mason leaves the page during the 10 seconds
- **THEN** the pending action is sent immediately (leaving the page flushes it) unless Mason pressed undo first, and is never duplicated

### Requirement: Snooze
Mason SHALL be able to snooze a Needs-you item until later today, tomorrow, or next week. Snooze SHALL hide the item and remove it from the headline and badge counts until the time passes, and SHALL NOT change the card or session. The snooze SHALL be stored server-side in the plugin's own state file (see `mission-control-data-access`), so every device sees the same snoozes.

#### Scenario: Snooze to tomorrow
- **WHEN** Mason snoozes an item until tomorrow
- **THEN** it leaves Needs you, the counts drop by one, and it returns with its original wait time tomorrow

#### Scenario: Snooze follows Mason across devices
- **WHEN** Mason snoozes an item on his desktop and then opens Mission Control on his phone
- **THEN** the item is hidden there too until the snooze time passes

### Requirement: Stale marking
An item waiting more than 48 hours SHALL be marked stale and sorted above non-stale items of the same type; ties SHALL sort oldest first.

#### Scenario: Ordering
- **WHEN** a 5-day item and a 1-day item are both Decisions
- **THEN** the 5-day item is listed first and marked "waiting 5d · stale"

### Requirement: Failed item at the failure threshold
Nobody retries a failed run: the scheduler runs the job again at its next time. A failed job SHALL enter Needs you as a Failed item (action "Open thread") when its failure streak is two or more, or when its streak is one or more and its run interval is 24 hours or longer. Below that threshold the failure SHALL appear only as a quiet note on the owning bot's In-flight row.

#### Scenario: Frequent job fails once
- **WHEN** a job that runs every 10 minutes has a failure streak of one
- **THEN** it appears only as a quiet note on that bot's In-flight row, reading "failed <time> · next run <time>"

#### Scenario: Frequent job keeps failing
- **WHEN** the same job's failure streak reaches two
- **THEN** the note leaves In flight and a Failed item appears in Needs you with "Open thread"

#### Scenario: Daily or weekly job fails once
- **WHEN** a job that runs daily or weekly has a failure streak of one
- **THEN** a Failed item appears in Needs you at once, because its next run is a day or more away

#### Scenario: Delivery failure
- **WHEN** a job's last status is a delivery failure while its failure streak is zero
- **THEN** it is classified as a failure streak of one

### Requirement: Run interval of a job
The run interval used by the failure threshold SHALL come from the job's schedule: the length of an interval schedule, the gap between the two fire times that follow the job's last run (or its creation time when it has never run), computed by a pure function that takes `now` as an argument, and 24 hours or longer for a one-time schedule.

#### Scenario: Interval schedule
- **WHEN** a job runs every 240 minutes
- **THEN** its run interval is 4 hours

#### Scenario: Weekly cron schedule
- **WHEN** a job's cron expression fires once a week
- **THEN** its run interval is 7 days

#### Scenario: One-time schedule
- **WHEN** a job is scheduled once
- **THEN** its run interval counts as 24 hours or longer

### Requirement: Calm empty state
When Needs you has no items the section SHALL state "Nothing needs you" plainly and SHALL NOT use alarm styling.

#### Scenario: Healthy
- **WHEN** the queue is empty
- **THEN** the section shows the calm empty state and In flight is collapsed by default
