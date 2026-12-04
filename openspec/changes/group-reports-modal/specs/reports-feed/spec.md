# Spec Delta

## ADDED Requirements

### Requirement: Reports are grouped by type
Reports SHALL show one row per distinct `job_id`, ordered with types that have any unread run first, then by latest run time, newest first. A row SHALL show the title, bot, latest delivered time, run count, an unread dot when any run is unread, and a one-line summary. The summary SHALL be the first line of the latest run's preview that is prose of at least 40 characters, with markdown syntax removed (else the last text line, else the last heading), or "Run in progress" while the latest run is running. This supersedes the earlier "title, bot and time only" rule.

#### Scenario: Daily job with many runs
- **WHEN** a job has 13 runs
- **THEN** Reports shows one row for it, "13 runs", and opening it shows the newest run

### Requirement: The viewer
Opening a row SHALL open a dialog on the latest run (full-screen at 640px and below). It SHALL trap focus, lock background scroll, close on Esc and Back, and return focus to the opening row. Earlier runs SHALL be a rail of the most recent 30 runs with a "Show older" control, plus a header stepper and `[`/`]` keys. Switching runs SHALL mark only the shown run read and SHALL NOT add history entries.

#### Scenario: Archive in the viewer
- **WHEN** the viewer archives the current run
- **THEN** it moves to the next older run (else the next newer), and closes when it was the last run; the type leaves the list

### Requirement: Deep link
`#/mission-control?report=<job_id>[&run=<session_id>]` SHALL open that type (and run) after a reload; an unknown run falls back to the latest, an unknown report to the list.

#### Scenario: Reload on a deep link
- **WHEN** the page is reloaded on `#/mission-control?report=abc&run=r2`
- **THEN** the viewer opens on run r2 of report abc
