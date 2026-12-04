# Spec Delta

## MODIFIED Requirements

### Requirement: Allow-listed write actions only
The only writes the plugin MAY cause are: answer a blocked card (decision comment plus unblock), reply to a blocked card (comment only), resume a blocked card (comment then unblock, or unblock only when no text is given), accept or request changes on a review card, `approval.respond`, `inbox.read`, `prompt.submit` to continue a report, and the update of its own state file. Each SHALL be user-initiated, except the last-visit update.

#### Scenario: Last-visit update
- **WHEN** Mason leaves the page or the tab becomes hidden (visibilitychange, with pagehide as a backup)
- **THEN** the last-visit time is sent, and if it never fires the previous baseline stays

#### Scenario: Reply without deciding
- **WHEN** Mason sends a note on a blocked card
- **THEN** only a comment is added and the card stays blocked

#### Scenario: Resume with text
- **WHEN** Mason sends a reply with "Send & resume"
- **THEN** the backend adds the comment and then unblocks the card, and performs no other write

#### Scenario: Resume without text
- **WHEN** Mason chooses "Resume without reply"
- **THEN** the backend unblocks the card and adds no comment

#### Scenario: Report full text
- **WHEN** a report's full text is needed for the opened item
- **THEN** it is read through `session.transcript` (which never attaches) when the gateway lists the `session-transcript-v1` capability, and otherwise the 280-character preview is shown with "Open thread"

#### Scenario: Unlisted write
- **WHEN** code attempts any other mutation, including complete, archive or block on a blocked card
- **THEN** the test suite fails

#### Scenario: Stale action
- **WHEN** Mason acts on a card that is no longer blocked with the same block event as shown
- **THEN** the backend refuses with a conflict, the page refreshes, and nothing is written

### Requirement: Writes use public Hermes verbs
Card actions SHALL go through the public `hermes kanban` command-line verbs (`comment`, `unblock`, `complete`, `reopen-review`), and session actions through the gateway methods the native UI uses. The backend MUST NOT import Hermes-internal kanban modules or write SQL, so that `hermes plugins validate` reports no private-import warning. Resume SHALL use only `comment` and `unblock`; no new verb is added.

#### Scenario: Review accept
- **WHEN** Mason accepts a review card
- **THEN** the backend runs `hermes kanban complete` for that card and writes nothing by any other path

#### Scenario: Resume verbs
- **WHEN** a resume with text is performed
- **THEN** the backend runs `hermes kanban comment` (author mason) and then `hermes kanban unblock` for that card, and nothing else

## ADDED Requirements

### Requirement: Resume is ordered and idempotent
The resume write SHALL re-check that the card is still blocked with the block event the page showed. It SHALL then add the comment only if an identical comment by Mason does not already exist since that block event, and unblock only after the comment succeeded. Its result SHALL report the card's resulting status, and a failure SHALL name the step that failed.

#### Scenario: Retry after a failed unblock
- **WHEN** a resume is retried with the same text after its unblock step failed
- **THEN** no second comment is added and the card is unblocked once

#### Scenario: Comment step fails
- **WHEN** the comment command fails
- **THEN** unblock is not run, the response names the comment step, and the card is unchanged

#### Scenario: Resulting status
- **WHEN** a resume succeeds on a card with an open parent
- **THEN** the response reports the card status todo

### Requirement: Open parents on Needs-you cards
Each Needs-you card in the page data SHALL carry the number of its parent cards that are not done, read through the same read-only connection as the rest of the board, so the page can predict whether a resume returns the card to ready or to todo.

#### Scenario: No parents
- **WHEN** a blocked card has no parent links
- **THEN** its open-parent count is 0

#### Scenario: Parent still open
- **WHEN** a blocked card has one parent in todo and one parent done
- **THEN** its open-parent count is 1
