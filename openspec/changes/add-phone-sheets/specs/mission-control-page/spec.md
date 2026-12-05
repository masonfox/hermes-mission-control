# Spec Delta

## ADDED Requirements

### Requirement: Phone sheets
At the narrow breakpoint, Needs-you rows and In flight bot rows SHALL open a full-height sheet (the Reports viewer's sheet pattern: scrim, inert page behind, scroll lock, focus trap, Esc and Back close, 44 px close target, placed below the host titlebar band) instead of expanding in place. Only one sheet is open at a time; the Reports viewer is unchanged. Widening the window closes an open sheet.

#### Scenario: One layer at a time
- **WHEN** a sheet is open
- **THEN** the page behind it is inert and its scroll is locked

#### Scenario: Back closes
- **WHEN** Mason presses Back with a sheet open
- **THEN** the sheet closes and the list is shown where it was

### Requirement: Keyboard order skips collapsed lines
Rows that are only a quiet idle line SHALL NOT take part in the j / k row order.

#### Scenario: j past an idle bot
- **WHEN** Mason presses j on the last full bot row above an idle bot's quiet line
- **THEN** focus moves to the next focusable row (a Reports row), not to the quiet line
