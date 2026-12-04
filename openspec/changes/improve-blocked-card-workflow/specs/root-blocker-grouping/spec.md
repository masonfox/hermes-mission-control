# Spec Delta

## Purpose
Show one ask per root blocker with the number of cards it holds back, using Kanban link edges rather than text.

## ADDED Requirements

### Requirement: Edge-only source
Grouping SHALL be computed from `task_links` only. Card ids mentioned in reasons, comments or titles SHALL NOT affect grouping.

#### Scenario: Text citation ignored
- **WHEN** a reason says "this blocks t_abc" but no link exists
- **THEN** the ask shows no held cards

### Requirement: Held count
For each ask the summary SHALL report `held.count`, the number of transitive descendants whose status is not done or archived, and `held.ids` capped at 10. The traversal SHALL be cycle-safe and read from the same snapshot as the rest of the summary.

#### Scenario: Two open descendants
- **WHEN** an ask card has a child that has its own child, both open
- **THEN** `held.count` is 2

#### Scenario: Finished descendants
- **WHEN** a descendant is done
- **THEN** it is not counted

#### Scenario: Cycle
- **WHEN** links form a cycle
- **THEN** evaluation terminates and each card is counted once

### Requirement: Root blocker and nesting
An ask with no open person-blocked or review ancestor SHALL be a root. An ask that has one SHALL report `nested_under` the root's id and SHALL render inside the root's group. Dependency-kind waits (cards in `todo` with an open parent) SHALL be listed under the card that unblocks them in `nested_waits`.

#### Scenario: One ask per root
- **WHEN** card A is blocked on Mason and card B, blocked on Mason, is its descendant
- **THEN** the lane shows A with "holding back" and B nested under it, not two separate top-level asks

#### Scenario: Dependency wait nests
- **WHEN** card C waits in todo on A
- **THEN** C appears under A's ask and not as a separate row

### Requirement: Label and degradation
A root with held cards SHALL show "holding back N cards" (singular for 1). When the grouping fields are absent or `grouping.enabled` is false, the page SHALL render the existing flat Needs-you list unchanged.

#### Scenario: Label
- **WHEN** `held.count` is 1
- **THEN** the text reads "holding back 1 card"

#### Scenario: Fields absent
- **WHEN** the summary has no grouping fields
- **THEN** the page output is identical to the current flat list
