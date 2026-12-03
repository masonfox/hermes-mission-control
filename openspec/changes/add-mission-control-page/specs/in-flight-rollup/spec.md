# Spec Delta

## Purpose
The In flight section: one row per bot summarizing what each is doing, its scheduled-job health, and board totals, without double-counting anything already shown in Needs you or Reports.

## ADDED Requirements

### Requirement: One row per bot
In flight SHALL show exactly one collapsed row per bot (default, ops, dev, librarian) with a status dot, bot name, and one status line. Expanding a row SHALL show up to three active cards in the card-naming form with a one-line latest status each.

#### Scenario: Working bot
- **WHEN** ops has one running card
- **THEN** its row reads "1 running · Migrate Honcho DB backup to NAS snapshot (t_8e41c2a0)" with a green dot

#### Scenario: Idle bot
- **WHEN** a bot has nothing running, ready, or scheduled
- **THEN** its row reads "Idle" with a gray dot

### Requirement: Waiting-on-you link
When a bot has items in Needs you, its row SHALL end with "<n> waiting on you" in the accent color, which when activated filters the page to that bot and moves to Needs you. A bot with none SHALL show no such text.

#### Scenario: Librarian
- **WHEN** librarian has three Needs-you items
- **THEN** the row reads "Idle · 3 waiting on you" and activating the link filters Needs you to librarian

### Requirement: Board totals that cannot contradict Needs you
The In-flight header SHALL show board totals as a small dim line with "waiting on you" and "waiting on cards/time" as separate figures; "blocked" MUST NOT be used unqualified. Waiting on you SHALL equal the number of kanban cards shown in Needs you (snoozed cards excluded, shown as "snoozed" only when non-zero). Waiting on cards/time SHALL count only dependency and transient blocks; scheduled cards have their own figure.

#### Scenario: Example line
- **WHEN** nothing needs Mason, six cards are blocked on cards or a transient condition, four are todo, two are scheduled, and 101 are done
- **THEN** the line reads "0 waiting on you · 6 waiting on cards/time · 4 todo · 2 scheduled · 101 done"

#### Scenario: Nothing needs Mason
- **WHEN** Needs you is empty, six cards are blocked with kind dependency or transient, and two cards are scheduled
- **THEN** the headline says "Nothing needs you" and the totals read "0 waiting on you · 6 waiting on cards/time · 2 scheduled" (the scheduled cards are not part of the six)

#### Scenario: Consistency
- **WHEN** the totals are rendered
- **THEN** their waiting-on-you figure equals the number of card items in Needs you

### Requirement: No unclassified figure
Untyped (legacy) blocked cards are waiting on a person and SHALL be counted as waiting on you, so the totals MUST NOT contain an "unclassified" figure.

#### Scenario: Untyped blocks are not hidden
- **WHEN** four cards are blocked with no block kind and two are blocked with needs_input
- **THEN** the totals show "6 waiting on you" and no "unclassified" figure appears

### Requirement: Quiet failure note below the threshold
When a job has failed but is below the Needs-you failure threshold (see `needs-you-queue`), the owning bot's row SHALL show one quiet note with a small red dot that states when it failed and when it runs next, for example "infra scout failed 11:00 AM · next run 3:00 PM". The wording SHALL NOT say "retrying", because nobody retries a failed run; the scheduler just runs the job again. The note SHALL NOT appear in Needs you or Reports, and SHALL disappear after the next successful run.

#### Scenario: Below threshold
- **WHEN** the ops infra scout (every 240 minutes) failed at 11:00 AM and has not failed again
- **THEN** the ops row shows "infra scout failed 11:00 AM · next run 3:00 PM" and the headline does not count it as needing Mason

#### Scenario: Next run succeeds
- **WHEN** the next run succeeds
- **THEN** the note is removed

### Requirement: Cron health from job state
For quiet jobs that file no Inbox item when their output is unchanged, the page SHALL derive health from each profile's job state (last run time, last status, last delivery error, next run time), never from the Inbox. Each bot row SHALL show a compact line such as "3 jobs · last checked 11:55 AM · next 3:55 PM"; expanding lists each job with those fields.

#### Scenario: Diff-gated job with no new report
- **WHEN** a job ran at 11:55 AM, found no change, and filed nothing
- **THEN** the row shows it as healthy with "last checked 11:55 AM" and no Reports row is created

#### Scenario: Delivery error
- **WHEN** a job's last delivery failed
- **THEN** it is treated as a failure with a streak of at least one and follows the failure-threshold rule

### Requirement: Failure classification
A job failure SHALL be classified as a quiet note or a Needs-you item by one rule, defined in one place and covered by tests: Needs you at a streak of two or more, or one or more for a job whose run interval is 24 hours or longer; otherwise a quiet note.

#### Scenario: Run interval source
- **WHEN** the interval is needed
- **THEN** it is the interval minutes, the gap between the two cron fires after the last run (or creation time) with the current time passed in, or 24 hours or longer for a one-time schedule

#### Scenario: Two consecutive failures
- **WHEN** a job's failure streak reaches two
- **THEN** the failure moves to Needs you

#### Scenario: One failure of a daily job
- **WHEN** a daily job has a failure streak of one
- **THEN** the failure is a Needs-you item immediately

#### Scenario: One failure of a frequent job
- **WHEN** a job that runs more than once a day has a failure streak of one
- **THEN** the failure is a quiet note on the bot's In-flight row

### Requirement: Collapsed by default when healthy
When Needs you is empty, In flight SHALL render collapsed to one line per bot, and Reports SHALL remain visible.

#### Scenario: Healthy page
- **WHEN** nothing needs Mason
- **THEN** In flight shows four single-line rows and Reports are visible below
