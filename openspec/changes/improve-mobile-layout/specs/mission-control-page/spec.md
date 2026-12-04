# Spec Delta

## MODIFIED Requirements

### Requirement: Card naming
Every kanban card reference SHALL read "Card title (t_id)" with the id at the end of the title, in a smaller, dimmer style, always visible and searchable. Titles MUST wrap to two lines on desktop and phone and MUST NOT be cut off with an ellipsis. Exception: in a Needs-you collapsed row at phone width, the id SHALL appear at the start of the meta row below the title instead of inline, still visible and searchable. At phone width, titles SHALL NOT break inside a hyphenated word.

#### Scenario: Long title on a phone
- **WHEN** a card title is longer than one line
- **THEN** it wraps to a second line and the id remains visible at the end of that line

#### Scenario: Needs-you row on a phone
- **WHEN** a Needs-you Decision for card t_9f2c1a77 is shown collapsed at 390 px width
- **THEN** the title line holds only the title, and the meta row below it begins with "t_9f2c1a77" in the dim id style

#### Scenario: Hyphenated word on a phone
- **WHEN** the title "Arm the dead-man's switch for the nightly re-index of the ingest queue" wraps at 390 px width
- **THEN** "dead-man's" and "re-index" each stay whole on one line

#### Scenario: Desktop unchanged
- **WHEN** any card title is shown at desktop width
- **THEN** it renders as "Card title (t_id)" with the id inline, exactly as before

### Requirement: Single time format
All clock times on the page SHALL use the 12-hour format with AM or PM and no leading zero (for example 7:02 AM, 11:00 AM, Sun 6:00 PM). Elapsed waits SHALL use compact durations (5d, 4h, 12m). Clock times SHALL never be shown without AM or PM, and 24-hour times SHALL NOT appear. In the phone job fields (LAST and NEXT), every time SHALL carry a day prefix: "Today" for the current day, the short weekday within six days, otherwise the short month and day.

#### Scenario: Weekly schedule
- **WHEN** a weekly job is shown with its schedule
- **THEN** it reads "Sun 6:00 PM", not "Sun 18:00"

#### Scenario: Failure time
- **WHEN** a failure is shown
- **THEN** it reads "failed 11:00 AM", not "failed 11:00"

#### Scenario: Phone job fields
- **WHEN** a job's LAST and NEXT are today at 7:01 AM and Friday at 7:00 AM, shown at phone width
- **THEN** they read "Today 7:01 AM" and "Fri 7:00 AM"; a time more than six days away reads "Dec 23 5:57 AM"

## ADDED Requirements

### Requirement: Phone layout leaves desktop unchanged
Phone-specific layout SHALL apply only when the host reports a narrow viewport. At desktop width the rendered page SHALL be pixel-identical to the build before the phone layout was introduced, for the same data, theme and clock.

#### Scenario: Desktop regression check
- **WHEN** the desktop harness captures (busy expanded, healthy, and the live fallback in dark, light and skin) are taken with the new bundle and with the pre-change bundle
- **THEN** every pair differs by zero pixels

### Requirement: Phone visual check
The visual check SHALL capture Needs you and In flight at 390 px width from a fixture that includes a never-run job, a bot with five jobs, titles with hyphenated words, a blocked decision with ⋯, and totals that include a snoozed figure. It SHALL keep before and after images of both sections.

#### Scenario: Mobile captures
- **WHEN** `npm run visual` runs
- **THEN** it writes the 390 px Needs-you and In-flight screenshots for the current bundle, next to the committed "before" images from the pre-change bundle
