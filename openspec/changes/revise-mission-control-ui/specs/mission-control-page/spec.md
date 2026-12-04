# Spec Delta

## ADDED Requirements

### Requirement: Readable reply field
Every reply box on the page SHALL have a boundary with at least 3:1 contrast against the surface it sits on, and placeholder text with at least 4.5:1 contrast against the field's own background. This SHALL hold in the dark theme, the light theme, and at least one custom skin, at rest and when focused, using theme variables only.

#### Scenario: Dark theme
- **WHEN** an expanded fallback card is shown in the dark theme
- **THEN** the measured boundary contrast is at least 3:1 and the placeholder contrast at least 4.5:1

#### Scenario: Custom skin
- **WHEN** the same card is shown in a custom skin
- **THEN** the same thresholds hold, and no color in the reply box is hard-coded

#### Scenario: Focus still visible
- **WHEN** the reply box takes focus
- **THEN** the focused boundary is visibly different from the resting boundary

### Requirement: Section headers
Each section (Needs you, In flight, Reports) SHALL have a header made of a small icon and an uppercase label in the accent color. In flight's header SHALL carry the board totals as a dim line, right-aligned on desktop and on its own line below the label at phone width. Each section's rows SHALL sit inside one bordered container, separated by thin lines.

#### Scenario: Desktop In flight header
- **WHEN** the page is shown at desktop width
- **THEN** the In flight header reads "IN FLIGHT" on the left, with the board totals line the page already shows ("4 waiting on you · 3 waiting on cards/time · 4 todo · 2 scheduled · 101 done") right-aligned in the same row

#### Scenario: No count pills
- **WHEN** any section header renders
- **THEN** it shows no count pill

### Requirement: Aligned row columns
In flight rows SHALL use a fixed bot column (status dot and bot name) followed by the activity text, with an expand control at the right edge. Report rows SHALL use a fixed unread-dot column, then the title, followed by "· bot · schedule · time" and the preview on the next line. Rows in a section SHALL share the same left edge for their text.

#### Scenario: In flight rows line up
- **WHEN** ops, default, dev and librarian rows are shown
- **THEN** their activity text starts at the same horizontal position

#### Scenario: Read and unread reports line up
- **WHEN** one report is unread and the next is read
- **THEN** both titles start at the same horizontal position, and only the unread one has the dot and a bold title

### Requirement: Bot names as written
Bot names SHALL appear as their lowercase profile names (default, ops, dev, librarian) in rows, meta lines, menus and messages. The only exception is the first word of the headline sentence, which is capitalized as a sentence start. The "<bot> recommends" label may be styled in uppercase.

#### Scenario: Meta line
- **WHEN** a librarian item is shown
- **THEN** its meta line reads "librarian · waiting 2d", not "Librarian · waiting 2d"

#### Scenario: Headline
- **WHEN** librarian owns three of four items
- **THEN** the headline still reads "Librarian is waiting on 3." with a capital L

### Requirement: Visual check against the design
The repository SHALL contain a rerunnable local check that renders the real built bundle with fixture page data in a headless browser, at the sizes of round-2 frames 1, 3 and 5. It SHALL save side-by-side images (design frame next to built page) under `docs/visual-checks/`, together with a list of what the Hermes component kit cannot do and the substitute used.

#### Scenario: Rerun without a dashboard login
- **WHEN** a developer runs the visual check on a machine with no Hermes login
- **THEN** it builds nothing remote, serves the committed bundle with fixture data, and rewrites the side-by-side images for frames 1, 3 and 5

#### Scenario: Contrast measured in the same run
- **WHEN** the visual check runs
- **THEN** it also measures the reply-box contrast in dark, light and one custom skin, and fails if a threshold is missed
