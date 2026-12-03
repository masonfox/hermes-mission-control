# Spec Delta

## MODIFIED Requirements

### Requirement: Item types and main actions
Each item SHALL show its type tag, title in the card-naming form, bot, wait time, the question or ask, and the bot's recommendation when one exists. The main action SHALL be consistent: Decision uses option buttons or Approve (yes/no only), or Reply when the ask has no buttons; Approval uses Allow and Deny; Review uses Accept and Request changes; Failed uses Open thread. Actions SHALL be text labels, never bare icons. The main action SHALL also be offered on the collapsed row, right-aligned, and SHALL behave exactly as the same action in the expanded item (including the 10-second hold).

#### Scenario: Review item
- **WHEN** a Review item renders
- **THEN** it offers "Accept" (filled when recommended) and "Request changes"

#### Scenario: Approval item
- **WHEN** a pending approval renders
- **THEN** it offers "Allow" and "Deny" and shows the redacted command or request as supplied by the gateway

#### Scenario: Collapsed decision with a recommendation
- **WHEN** a collapsed Decision recommends "Keep both"
- **THEN** the row shows a right-aligned "Keep both" button, and pressing it holds that decision for 10 seconds with Undo without expanding the row

#### Scenario: Collapsed fallback decision
- **WHEN** a collapsed Decision has no decision buttons
- **THEN** the row's main action is "Reply", which expands the item and puts focus in its reply box

### Requirement: Reply box and note gating
The reply box SHALL start empty with only the placeholder "Reply to <bot>…". On a blocked card it SHALL always show "Send & resume" and "Send note", both disabled until the box contains non-whitespace text, with helper text "Type a reply to enable". "Approve with note" SHALL be shown only for a yes/no ask, disabled under the same rule. Typed text SHALL be attached to whichever option is chosen.

#### Scenario: Send on a card with no buttons
- **WHEN** Mason types text on a fallback card and presses "Send note"
- **THEN** it is added as a comment, and the card is neither decided nor unblocked

#### Scenario: Either/or decision
- **WHEN** the ask is not yes/no
- **THEN** the note is attached to the chosen option, and "Approve with note" does not appear

#### Scenario: Empty box
- **WHEN** a decision is expanded and nothing has been typed
- **THEN** the box shows only the placeholder; "Send & resume", "Send note" and (for yes/no) "Approve with note" are visible but disabled, with the helper text

#### Scenario: Note typed
- **WHEN** Mason types "ok, but keep the audiobook edition separate"
- **THEN** "Send & resume", "Send note" and (for yes/no) "Approve with note" become enabled, and the note is recorded with whichever action he takes

#### Scenario: Primary emphasis on a fallback card
- **WHEN** the card has no decision buttons
- **THEN** "Send & resume" is the filled primary action and "Send note" is outlined

#### Scenario: Primary emphasis on a decision card
- **WHEN** the card has decision buttons
- **THEN** the recommended option stays the only filled action and both send actions are outlined

### Requirement: Ten-second undo
Every card write started from Needs you (a decision, a review action, Send & resume, Send note, and Resume without reply) SHALL be held for 10 seconds before it is sent, with an Undo control, and SHALL be sent exactly once. While held, the message SHALL state the action and its resulting status. The expanded panel SHALL state "You can undo for 10 seconds."

#### Scenario: Undo
- **WHEN** Mason approves and then clicks Undo within 10 seconds
- **THEN** nothing is written to the card and the item returns to its prior state, with any typed text restored to the reply box

#### Scenario: Page closed during the window
- **WHEN** Mason leaves the page during the 10 seconds
- **THEN** the pending action is sent immediately (leaving the page flushes it) unless Mason pressed undo first, and is never duplicated

#### Scenario: Held Send & resume
- **WHEN** Mason presses "Send & resume" on a librarian card with no open parent
- **THEN** the row shows "Sent · librarian will resume" with Undo for 10 seconds

## ADDED Requirements

### Requirement: Send & resume
"Send & resume" on a blocked card SHALL add the typed text as a comment authored by Mason and then unblock the card, so its bot picks it up again. The card goes to ready, or to todo when it still has an open parent, as the kanban decides. The comment SHALL be written before the unblock and never more than once.

#### Scenario: Fallback card resumed
- **WHEN** Mason types "Go with A, but keep the mobi until the EPUB is verified" on a blocked librarian card and presses "Send & resume", and the 10 seconds pass
- **THEN** the card gets exactly that comment and is unblocked once, and the item leaves Needs you on the next refresh

#### Scenario: Card with an open parent
- **WHEN** the card still has an open parent card
- **THEN** the held message reads "Sent · back to todo, waits on 1 card" and the card goes to todo after the unblock

### Requirement: Send note
"Send note" on a blocked card SHALL add the typed text as a comment authored by Mason and SHALL NOT change the card's status. The held message SHALL read "Sent · stays blocked".

#### Scenario: Note only
- **WHEN** Mason presses "Send note" and the 10 seconds pass
- **THEN** the card has the comment, is still blocked with the same block event, and stays in Needs you

### Requirement: Resume without reply
Each blocked-card row SHALL have an overflow menu (⋯), labelled "More actions" for assistive technology, offering "Resume without reply". This SHALL unblock the card without adding a comment, held for 10 seconds with Undo. Items that are not blocked cards SHALL NOT show this entry. No complete, archive or delete action SHALL be offered.

#### Scenario: Resume from the menu
- **WHEN** Mason opens ⋯ on a blocked card and chooses "Resume without reply"
- **THEN** the row shows "Resumed · librarian will pick it up" with Undo, and after 10 seconds the card is unblocked with no new comment

#### Scenario: Review item menu
- **WHEN** Mason opens ⋯ on a Review item
- **THEN** "Resume without reply" is not offered

### Requirement: Resume failure is safe
A resume SHALL never unblock a card without its comment when text was given. If the comment fails, nothing SHALL be written and the text returns to the reply box. If the unblock fails after the comment, the card stays blocked with the comment. A retry SHALL only unblock, never repeat the comment. Once sent, a resume cannot be undone from the page.

#### Scenario: Unblock fails after the comment
- **WHEN** the comment is written but the unblock step fails
- **THEN** the page says "Sent as a note · resume failed" with a "Retry resume" action, the card is still blocked, and a retry unblocks without a second comment

#### Scenario: Comment fails
- **WHEN** the comment step fails
- **THEN** the page says "Could not send. Nothing was changed.", the card is unchanged, and the typed text is back in the reply box

#### Scenario: Card changed meanwhile
- **WHEN** the card is no longer blocked with the block event the page showed when the held action is sent
- **THEN** nothing is written, the page says the card changed, and the queue refreshes

#### Scenario: Actual status differs from the prediction
- **WHEN** the held message predicted "will resume" but the backend reports the card went to todo
- **THEN** the page states the actual status ("back to todo, waits on 1 card")

### Requirement: Collapsed dense rows
Needs-you items SHALL be collapsed by default. A collapsed row SHALL show, left to right, a fixed-width type tag column (Decision, Review, Approval, Clarify or Failed) and a block holding the bold title with its dim, smaller id and a meta line. The meta line reads "<bot> · waiting <d> · <ask or summary> · Rec: <recommendation>". The main action is right-aligned. Rows are separated by thin lines inside one bordered section.

#### Scenario: Meta line
- **WHEN** a librarian Decision has waited 1 day and recommends "Next ingest"
- **THEN** its meta line reads "librarian · waiting 1d · Run the trace on the next ingest, or wait for Saturday's batch? · Rec: Next ingest."

#### Scenario: Stale item
- **WHEN** an item has waited 5 days
- **THEN** only the wait text ("waiting 5d · stale") is amber; the tag and the rest of the row use neutral colors

#### Scenario: Phone
- **WHEN** the row is shown at phone width
- **THEN** the tag, bot and wait share the first line, the title and meta line follow, and the main action sits below them, left-aligned

### Requirement: Single expanded item
At most one Needs-you item SHALL be expanded at a time. Expanding an item SHALL collapse any other. Keyboard focus moving with j/k SHALL NOT expand a row. On desktop the expanded item SHALL show the question, context and reply on the left, and a shaded "<bot> recommends" panel on the right holding the recommendation, the option buttons or Approve, Approve with note (yes/no), Snooze and the undo note.

#### Scenario: Expanding another item
- **WHEN** one item is expanded and Mason presses enter on another
- **THEN** the first collapses and the second expands

#### Scenario: Fallback item layout
- **WHEN** the expanded item has no recommendation and no decision buttons
- **THEN** it uses one column: question, clamped context, reply box with "Send & resume" and "Send note", Snooze, and Open thread

### Requirement: Tamed item body
In an expanded item, WHY and detail text longer than 2 lines SHALL be clamped to 2 lines with a "More" control that reveals the rest. Absolute file paths and error codes in that text SHALL be shown as monospace chips. Activating a chip SHALL copy its exact text and confirm with "Copied". Text that is neither SHALL be shown as written.

#### Scenario: Long WHY on the live card
- **WHEN** the WHY of t_4853ea09 is shown
- **THEN** two lines are visible with "More", `invalid_format` is a chip, and "/Users/…/convert/A Christmas Memory - Truman Capote.epub" is one chip ending at ".epub"

#### Scenario: Copy a path
- **WHEN** Mason activates a path chip
- **THEN** the full path is copied unchanged and a "Copied" confirmation appears

#### Scenario: Lettered options listed
- **WHEN** an expanded either/or item came from lettered options
- **THEN** each option's full text is listed under the question with its letter, and the buttons use the short labels
