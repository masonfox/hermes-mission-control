# Spec Delta

## ADDED Requirements

### Requirement: Phone totals as chips
At phone width, the In-flight board totals SHALL render as a two-column grid of chips, one figure per chip, in the same order and with the same text as the desktop totals line. A chip MUST NOT wrap mid-figure. "Waiting on you" SHALL keep the accent color. At desktop width the totals line SHALL be unchanged.

#### Scenario: Five figures
- **WHEN** the totals are "2 waiting on you · 4 waiting on cards/time · 5 scheduled · 140 done · 1 snoozed" at 390 px width
- **THEN** five chips appear in two columns (three rows), and "1 snoozed" is a whole chip, never a lone word on a wrapped line

#### Scenario: Desktop
- **WHEN** the same totals are shown at desktop width
- **THEN** they render as the single right-aligned middot line, as before

### Requirement: Phone bot row headers
At phone width, a bot row SHALL NOT show two unlabeled counts that read as duplicates. The kanban scheduled figure SHALL read "<n> scheduled cards". The expansion SHALL show the cron jobs under a single heading "Scheduled jobs · <n>" in place of both the separate cron summary line and the existing "Scheduled jobs" heading. The expand chevron SHALL be larger and higher contrast than on desktop.

#### Scenario: Scheduled bot with five jobs
- **WHEN** a bot with 2 scheduled cards and 5 cron jobs is expanded at 390 px width
- **THEN** its status line reads "2 scheduled cards", and the expansion shows one heading "Scheduled jobs · 5" followed by five job rows

#### Scenario: Chevron contrast
- **WHEN** a bot row is shown at phone width
- **THEN** its chevron uses the secondary text color, not the tertiary one

### Requirement: Phone bot status dot
At phone width, a bot row's status dot SHALL be larger than on desktop. Its tone mapping (good / muted / bad) SHALL be the same as on desktop; state color for scheduled jobs is carried by the job pills.

#### Scenario: Bot dot tone unchanged
- **WHEN** a scheduled-only or idle bot row is shown at phone width
- **THEN** its status dot is 8 px and keeps the muted tone it has on desktop

### Requirement: Phone job rows
At phone width, each scheduled job in an expanded bot row SHALL render on two lines. Line 1 holds the job name and a status pill. The pill SHALL begin with a 6 px dot in the pill's state color (green for ok, red for failed or delivery failed, neutral for paused or not run yet). Line 2 holds two labeled fields, LAST and NEXT, with times in the day-prefixed format. Every job SHALL show both fields, whatever its state.

#### Scenario: Healthy job
- **WHEN** a job last ran today at 7:01 AM with status ok and next runs Friday at 7:00 AM
- **THEN** line 1 reads "<name>" with an "ok" pill in the success tone led by a green dot, and line 2 reads "LAST Today 7:01 AM" and "NEXT Fri 7:00 AM"

#### Scenario: Never-run job
- **WHEN** a job has never run and next runs on Dec 23 at 5:57 AM
- **THEN** it has the same two-line structure, with a "not run yet" pill in a neutral tone led by a neutral dot, "LAST Never" and "NEXT Dec 23 5:57 AM"

#### Scenario: Paused job
- **WHEN** a job is paused or disabled
- **THEN** its pill reads "paused" in a neutral tone and NEXT reads "Paused"

#### Scenario: Failing job
- **WHEN** a job's last run or delivery failed
- **THEN** its pill reads "failed" or "delivery failed" in the failure (red) tone, led by a red dot

#### Scenario: Desktop
- **WHEN** an expanded bot row is shown at desktop width
- **THEN** its jobs render as the single middot lines under the "Scheduled jobs" heading, as before
