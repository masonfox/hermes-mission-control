# Spec Delta

## ADDED Requirements

### Requirement: Optimistic removal of resolved items
An action that resolves a Needs-you item SHALL remove it from Needs you, its counts and the badge as soon as it is
activated, on desktop and in the phone sheet, and keep it removed until a read that started after the write settled
has been published. A failed write SHALL put the item back at once. Send note SHALL NOT remove the item.

#### Scenario: Removed on click
- **WHEN** Mason activates a resolving action (a decision, a review action, Send & resume, Resume without reply,
  Retry resume, or approval Allow or Deny)
- **THEN** the item leaves the list, its counts and the badge in the same render, before the write settles

#### Scenario: Only item
- **WHEN** Mason acts on the only Needs-you item from its phone sheet
- **THEN** the sheet closes and the empty state shows at once

#### Scenario: Stale poll
- **WHEN** a read that started before the write settled is published, while the write is out or after it settled
- **THEN** the item stays removed

#### Scenario: Failure
- **WHEN** the write fails
- **THEN** the item returns at once and the failure is reported as before, with the typed text restored where it was
  before

#### Scenario: Send note
- **WHEN** Mason sends a note only
- **THEN** the item stays listed with its sending state

## MODIFIED Requirements

### Requirement: Immediate send
Every card write started from Needs you (a decision, a review action, Send & resume, Send note, Resume without reply,
and Retry resume) SHALL be sent when the control is activated, with no hold and no Undo control, and SHALL be sent
exactly once per item and block event. A write that leaves the item listed (Send note), and a failed write's item
until the re-read lands, SHALL show an in-progress state with the resulting status and keep its controls disabled.
A resolving write's resulting status SHALL be shown as a toast once it succeeds. Failure, partial failure and a
stale-event conflict SHALL surface as before.

#### Scenario: Sent on click
- **WHEN** Mason clicks any Needs-you action
- **THEN** the write is sent at once and no Undo control is shown

#### Scenario: Double activation
- **WHEN** the same control is activated again while its write is out
- **THEN** nothing more is sent

#### Scenario: Send note shows its status
- **WHEN** Mason sends a note only
- **THEN** the row stays listed, shows the in-progress state with "Sent · stays blocked", and its controls stay
  disabled until the write settles and a later read is published

#### Scenario: Resolving write confirmed by a toast
- **WHEN** a resolving write (for example Send & resume) succeeds
- **THEN** its resulting status ("Sent · librarian will resume") is shown as a toast

#### Scenario: Status correction
- **WHEN** a resume succeeds but the returned card status differs from the one predicted
- **THEN** the correction is shown as the toast in place of the predicted status

#### Scenario: Failed write held until the re-read
- **WHEN** a resolving write fails
- **THEN** the item returns with its controls disabled until the re-read lands

#### Scenario: Stale conflict
- **WHEN** the card is no longer blocked on the event the page showed
- **THEN** nothing is written and the page says the card changed
