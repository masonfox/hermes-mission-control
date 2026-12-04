# Spec Delta

## Purpose
Make a silent failure of the hooks visible, because the validator fails open.

## ADDED Requirements

### Requirement: Contract check
The repository SHALL include `scripts/check-hook-contract.py`, which reads the installed hermes-agent source and asserts the hooks and shapes this plugin relies on, and exits non-zero naming the first failing item.

#### Scenario: Pass on v0.23.6
- **WHEN** run against hermes-agent v0.23.6
- **THEN** it exits 0

#### Scenario: Renamed hook
- **WHEN** `VALID_HOOKS` lacks `on_kanban_dispatch_tick`
- **THEN** it exits non-zero and names that hook

### Requirement: Startup self-check
`register()` SHALL record `health.json` with the Hermes version, which required hooks are present and the check time, and SHALL NOT raise if a hook is missing.

#### Scenario: Missing hook
- **WHEN** a required hook name is absent from `VALID_HOOKS`
- **THEN** `health.json` records it, the plugin still loads, and the health line reports degraded

### Requirement: Liveness cross-check
Every new `blocked` event of kind needs_input or capability SHALL have a validation ledger row within 60 seconds; an event without one SHALL mark `health.validation` degraded with the card id. The reminder runner SHALL record `last_tick_at` on each run.

#### Scenario: Hook not firing
- **WHEN** a needs_input block event has no ledger row after 60 seconds
- **THEN** `health.validation` is `degraded` naming the card, including the case that the card's profile does not load the plugin

### Requirement: Visible health line
`GET /summary` SHALL include `health {validation, ladder, push}` each `ok`, `degraded` or `off` with a reason. The page SHALL show one line under the In flight header when any value is not `ok` and nothing when all are ok.

#### Scenario: All ok
- **WHEN** all three are ok
- **THEN** no health line is rendered

#### Scenario: Degraded
- **WHEN** `health.validation` is degraded
- **THEN** the line reads that block validation is not running and names the reason
