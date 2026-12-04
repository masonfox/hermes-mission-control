# Spec Delta

## Purpose
Clarify who a block is for and add an optional line for the consequence of the answer, without changing the existing format.

## ADDED Requirements

### Requirement: Kind states who the wait is on
The convention SHALL state that kind `needs_input` means a wait on Mason, `capability` a hard wall that needs a human and still carries an `ASK:`, `dependency` a wait on another card or agent (with a `kanban_link` from the unblocking card), and `transient` a failure expected to clear. A block SHALL always set a kind.

#### Scenario: Agent-to-agent wait
- **WHEN** a card waits on another agent's card
- **THEN** it blocks with kind `dependency` and a `kanban_link`, and does not appear as a decision for Mason

### Requirement: Optional NEXT line
The parser SHALL accept an optional `NEXT:` labeled line (one sentence, capped at 200 characters) among the leading labeled lines. A reason without it SHALL be equally valid, and its absence SHALL never cause a veto or a warning.

#### Scenario: NEXT present
- **WHEN** a reason has `ASK:`, `RECOMMEND:` and `NEXT: I merge, rebuild and rerun the live check.`
- **THEN** the parse result carries the NEXT text and the Needs-you card shows it under the recommendation

#### Scenario: NEXT absent
- **WHEN** a reason has no `NEXT:` line
- **THEN** the parse result and the card are exactly as before this change
