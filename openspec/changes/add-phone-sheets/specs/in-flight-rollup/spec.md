# Spec Delta

## ADDED Requirements

### Requirement: Rows ordered by urgency
In flight rows SHALL be ordered: bots with items waiting on you, then bots with a running card, then bots with ready or scheduled cards or a quiet failure note, then idle bots. Bots of the same urgency keep the fixed bot order.

#### Scenario: Running before idle
- **WHEN** nothing waits on ops, ops has a running card and default is idle with a job
- **THEN** ops is listed above default

### Requirement: Healthy idle bots collapse
A bot with nothing waiting, running, ready or scheduled, no scheduled jobs, no failure note and a readable gateway SHALL be shown as one quiet, non-interactive line ("<bot> · idle, nothing scheduled") instead of a full row. A bot with any of those keeps its row.

#### Scenario: Idle without jobs
- **WHEN** a bot is idle and has no jobs
- **THEN** it appears as one quiet line and opens no sheet

### Requirement: Running card timing
A running card SHALL show how long it has been running and its latest activity text on the bot's row and in its expansion or sheet, when the board payload carries them (the card's `since` and `latest`). When the payload has no start time the elapsed figure is omitted. No additional polling is added.

#### Scenario: Running card
- **WHEN** a card started 18 minutes ago and its latest line is "Copied 3 of 5 snapshots"
- **THEN** the row shows "running 18m · last activity: Copied 3 of 5 snapshots"

### Requirement: Relative next run
A job's next run (job line, NEXT field, and the cron line) SHALL read relative ("in 1h 6m") when it is ahead of now, with the absolute time as the tooltip; a run not ahead of now keeps the clock time.

#### Scenario: Next run
- **WHEN** a job's next run is 66 minutes away
- **THEN** it reads "in 1h 6m" and its tooltip is the day and clock time

### Requirement: Phone bot sheet
At the narrow breakpoint only, activating a bot row SHALL open the same sheet shell as Needs you, showing the bot's active cards (state and elapsed time, title, id, latest), its scheduled jobs as the two-line job cards (or the gap text), and a Previous / "n of N" / Next footer stepping through the bots that have a row. At desktop width bot rows expand in place as before.

#### Scenario: Tap a bot on a phone
- **WHEN** Mason taps the ops row at 390 px width
- **THEN** a sheet shows its active cards and job cards, and Next shows the next bot
