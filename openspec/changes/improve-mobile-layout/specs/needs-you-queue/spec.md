# Spec Delta

## MODIFIED Requirements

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
- **THEN** it renders as a stacked card: a header line with the type tag and bot on the left and the wait on the right, then the full-width title, then a meta row with the card id and any ask, summary or recommendation text, then a full-width action row
- **AND** the wait text is visually stronger than the tag and bot (heavier weight and a brighter neutral), and stays amber when stale

#### Scenario: Phone action row
- **WHEN** a collapsed row with a main action is shown at phone width
- **THEN** the main action (or the Allow and Deny pair, which share the row equally) stretches across the row's width, and ⋯, when present, sits at the row's right edge
- **AND** no action is left-aligned with empty space to its right

#### Scenario: Desktop unchanged
- **WHEN** the row is shown at desktop width
- **THEN** it renders exactly as before this change (tag column, title with inline id, one meta line, right-aligned action in the row trail)

## ADDED Requirements

### Requirement: Phone tap targets
At phone width, every interactive control in a Needs-you collapsed row (the main action buttons, ⋯, Open thread) SHALL have a hit area at least 44 px tall and at least 44 px wide.

#### Scenario: Kebab on a blocked card
- **WHEN** a blocked decision row is shown at 390 px width
- **THEN** the ⋯ button's bounding box is at least 44 × 44 px

#### Scenario: Main action
- **WHEN** a Decision row with a recommended option is shown at 390 px width
- **THEN** the recommended-option button is at least 44 px tall
