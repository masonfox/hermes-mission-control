# Spec Delta

## Purpose
The Needs you section: the decision-ready queue of items that are waiting specifically on Mason, with one consistent main action per item type, and nothing that another bot or the clock can resolve.

## ADDED Requirements

### Requirement: Inclusion rule
An item SHALL appear in Needs you if and only if it is one of: a kanban card with status blocked and block kind needs_input; a card in review status; a pending approval or clarify prompt; or a failure whose retry has also failed. Cards blocked on another card (dependency) or on time (scheduled or waiting) MUST NOT appear.

#### Scenario: Needs-input card
- **WHEN** a card is blocked with kind needs_input
- **THEN** it appears as a Decision item

#### Scenario: Dependency block
- **WHEN** a card waits on a parent card or a future time
- **THEN** it does not appear in Needs you

#### Scenario: Review card
- **WHEN** a card is in review status
- **THEN** it appears as a Review item

#### Scenario: Untyped block
- **WHEN** a blocked card has no block kind
- **THEN** it does not appear in Needs you and is counted as unclassified in the In-flight totals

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
The reply box SHALL start empty with only the placeholder "Reply to <bot>…". "Approve with note" SHALL be disabled until the box contains non-whitespace text, and the interface SHALL say so (helper text "Type a note to enable"). A Send action SHALL appear only once text is typed and sends the text as a reply without deciding. Typed text SHALL be attached to whichever option is chosen.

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
- **THEN** the pending action is sent once at the end of the window or cancelled by an explicit undo, never duplicated

### Requirement: Snooze
Mason SHALL be able to snooze a Needs-you item until later today, tomorrow, or next week. Snooze SHALL hide the item and remove it from the headline and badge counts until the time passes, and SHALL NOT change the card or session.

#### Scenario: Snooze to tomorrow
- **WHEN** Mason snoozes an item until tomorrow
- **THEN** it leaves Needs you, the counts drop by one, and it returns with its original wait time tomorrow

### Requirement: Stale marking
An item waiting more than 48 hours SHALL be marked stale and sorted above non-stale items of the same type; ties SHALL sort oldest first.

#### Scenario: Ordering
- **WHEN** a 5-day item and a 1-day item are both Decisions
- **THEN** the 5-day item is listed first and marked "waiting 5d · stale"

### Requirement: Failed item after retry fails
A failure SHALL enter Needs you only after the retry has also failed, as a Failed item with the action "Open thread". While a retry is pending the failure SHALL be shown only as a quiet note in In flight.

#### Scenario: Retry pending
- **WHEN** a job has failed once and its retry has not yet failed
- **THEN** it appears only as a note on that bot's In-flight row

#### Scenario: Retry failed
- **WHEN** the retry has also failed
- **THEN** the note leaves In flight and a Failed item appears in Needs you with "Open thread"

### Requirement: Calm empty state
When Needs you has no items the section SHALL state "Nothing needs you" plainly and SHALL NOT use alarm styling.

#### Scenario: Healthy
- **WHEN** the queue is empty
- **THEN** the section shows the calm empty state and In flight is collapsed by default
