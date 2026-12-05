# Spec Delta

## ADDED Requirements

### Requirement: Optimistic removal of resolved items
An action that resolves a Needs-you item (a decision, a review action, Send & resume, Resume without reply, Retry
resume, approval Allow or Deny) SHALL remove the item from Needs you, its counts and the badge as soon as it is
activated, on desktop and in the phone sheet. The item SHALL stay removed until a read that started after the write
settled has been published; a read started before the write SHALL NOT bring it back. A failed write SHALL put the
item back at once with the existing failure handling. Send note SHALL NOT remove the item.

#### Scenario: Removed on click
- **WHEN** Mason activates a resolving action
- **THEN** the item leaves the list in the same render, before the write settles

#### Scenario: Only item
- **WHEN** Mason acts on the only Needs-you item from its phone sheet
- **THEN** the sheet closes and the empty state shows at once

#### Scenario: Stale poll
- **WHEN** a summary read that started before the write is published while the write is out
- **THEN** the item stays removed

#### Scenario: Failure
- **WHEN** the write fails
- **THEN** the item returns and the failure is reported as before, with the typed text restored where it was before

#### Scenario: Send note
- **WHEN** Mason sends a note only
- **THEN** the item stays listed with its sending state
