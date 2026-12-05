# Spec Delta

## REMOVED Requirements

### Requirement: Ten-second undo
**Reason**: Mason decided the hold is not necessary.
**Migration**: Replaced by "Immediate send".

## ADDED Requirements

### Requirement: Immediate send
Every card write started from Needs you (a decision, a review action, Send & resume, Send note, Resume without reply, and Retry resume) SHALL be sent when the control is activated, with no hold and no Undo control, and SHALL be sent exactly once per item and block event. While the write is out, the row SHALL show an in-progress state with the resulting status and its controls SHALL stay disabled. Failure, partial failure and a stale-event conflict SHALL surface as before.

#### Scenario: Sent on click
- **WHEN** Mason clicks any Needs-you action
- **THEN** the write is sent at once and no Undo control is shown

#### Scenario: Double activation
- **WHEN** the same control is activated again while its write is out
- **THEN** nothing more is sent

#### Scenario: Stale conflict
- **WHEN** the card is no longer blocked on the event the page showed
- **THEN** nothing is written and the page says the card changed
