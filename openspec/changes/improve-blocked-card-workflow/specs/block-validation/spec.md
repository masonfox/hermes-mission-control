# Spec Delta

## Purpose
Make a block say who it waits on and, when it waits on Mason, carry a parseable ask, by checking `kanban_block` calls once per card run, without ever trapping an agent or breaking a block.

## ADDED Requirements

### Requirement: Scope of the check
The plugin SHALL register a `pre_tool_call` hook that acts only when `tool_name` is `kanban_block`. For every other tool it SHALL return no directive. A `dependency` block with no open parent SHALL be checked as `needs_input`, because core records it as `needs_input`.

#### Scenario: Other tools untouched
- **WHEN** any tool other than `kanban_block` is called
- **THEN** the hook returns no directive and writes nothing

#### Scenario: Dependency with no open parent
- **WHEN** a worker calls `kanban_block` with kind `dependency` and every parent of the card is done or archived
- **THEN** the call is checked under the needs_input rule

### Requirement: Veto once per card run
For kind `needs_input` or `capability` whose reason does not parse to a valid ask, or for an absent kind, the hook SHALL return `{"action": "block", "message": <redo message>}` the first time, and SHALL return no directive the second time within the same `(task_id, run_id)`. Kinds `dependency` (with an open parent) and `transient` SHALL pass without a check.

#### Scenario: First deficient call
- **WHEN** a worker blocks with kind needs_input and a reason that does not start with `ASK:`
- **THEN** the call is vetoed, the ledger records `vetoed` for the task and run, and the card stays running

#### Scenario: Second deficient call
- **WHEN** the same run calls `kanban_block` again with a deficient reason
- **THEN** the call goes through, the ledger records `passed_unvalidated`, and Mission Control marks the card with an unstructured-ask chip

#### Scenario: Missing kind
- **WHEN** a worker blocks with no kind, even with a valid ASK line
- **THEN** the first call is vetoed with the message asking for a kind

#### Scenario: Valid ask
- **WHEN** a worker blocks with kind needs_input and a reason whose leading lines include `ASK:`
- **THEN** the call passes and the ledger records `passed_valid`

#### Scenario: Vetoes do not feed the loop detector
- **WHEN** a call is vetoed
- **THEN** no `blocked` event is written and the card's block recurrence count is unchanged

### Requirement: Redo message
The veto message SHALL name the required lines (`ASK:`, `OPTIONS:`, `RECOMMEND:`, `WHY:`), require a `kind`, state that `needs_input` means Mason and that a wait on another agent or card is `dependency` with a `kanban_link`, and state that the next call will go through unchanged.

#### Scenario: Message content
- **WHEN** a call is vetoed
- **THEN** the returned message contains all four labels, the words `needs_input` and `dependency`, and the sentence that the next attempt is accepted

### Requirement: Fail open
The hook SHALL return no directive and SHALL record `failed_open` with the exception class on any error, on a missing task id or run id, on a missing or unreadable ledger, or when it exceeds its 250 ms budget. It SHALL never raise.

#### Scenario: Unreadable ledger
- **WHEN** `validation.json` is corrupt
- **THEN** the call passes, `failed_open` is recorded where possible, and the hook never raises

#### Scenario: Kill switch
- **WHEN** `config.json` has `block_validation.enabled` false
- **THEN** the hook returns no directive without reading the ledger

### Requirement: Shared parser fixtures
The Python parser used by the hook SHALL pass the same fixture file as the TypeScript parser and `ask_block_audit.py`.

#### Scenario: Fixture parity
- **WHEN** the fixture suite runs
- **THEN** all three parsers agree on valid/invalid and on mode for every fixture
