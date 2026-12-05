# Spec Delta

## ADDED Requirements

### Requirement: Mark all read in the Reports viewer
The Reports viewer's footer SHALL carry a "Mark all read" button that marks every unread run of the open report type read, one `inbox.read` write per run through the existing read state (no new storage). While runs are unread it SHALL show their count ("Mark all read (3)"); with none unread it SHALL stay in place, disabled, labelled "Mark all read". It SHALL act only on the runs the viewer lists for the open type (the types listed already reflect the page's search and bot filter), never on other types. The change SHALL be optimistic; a run whose write fails SHALL revert to unread and an error toast SHALL say how many. On the phone it SHALL be a 44 px-minimum target on its own row; it SHALL be keyboard operable. It SHALL use the footer's existing button style and `--ui-*` tokens only. The Needs-you and In flight sheets SHALL be unchanged.

#### Scenario: Unread runs
- **WHEN** a type has 3 runs and 2 are still unread after opening the latest, and Mason activates "Mark all read (2)"
- **THEN** both are marked read (one write each, none for other types), and the button reads "Mark all read" and is disabled

#### Scenario: Nothing unread
- **WHEN** every run of the open type is read
- **THEN** the button is shown disabled and does nothing

#### Scenario: A write fails
- **WHEN** one run's read write is rejected
- **THEN** that run returns to unread, the others stay read, and an error toast says "Could not mark 1 run read."
