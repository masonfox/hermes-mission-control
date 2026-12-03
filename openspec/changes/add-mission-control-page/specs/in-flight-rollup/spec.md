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
The In-flight header SHALL show board totals as a small dim line in which "waiting on you" and "waiting on cards or time" are separate figures, for example "0 waiting on you · 6 waiting on cards/time · 4 todo · 2 scheduled · 101 done". The word "blocked" MUST NOT be used unqualified. The waiting-on-you figure SHALL equal the Needs-you card count, and an "unclassified" figure SHALL appear only when untyped blocked cards exist.

#### Scenario: Nothing needs Mason
- **WHEN** Needs you is empty and six cards are blocked on other cards or time
- **THEN** the headline says "Nothing needs you" and the totals show "0 waiting on you · 6 waiting on cards/time"

#### Scenario: Consistency
- **WHEN** the totals are rendered
- **THEN** their waiting-on-you figure equals the number of card items in Needs you

### Requirement: Quiet failure note while retrying
While a failed job's retry is pending, the owning bot's row SHALL show one quiet note with a small red dot, for example "infra scout failed 11:00 AM · retrying". The note SHALL NOT appear in Needs you or Reports, and SHALL disappear when the retry succeeds.

#### Scenario: Retry pending
- **WHEN** ops infra scout failed at 11:00 AM and has not yet failed again
- **THEN** the ops row shows "infra scout failed 11:00 AM · retrying" and the headline does not count it as needing Mason

#### Scenario: Retry succeeds
- **WHEN** the next run succeeds
- **THEN** the note is removed

### Requirement: Cron health from job state
For quiet jobs that file no Inbox item when their output is unchanged, the page SHALL derive health from each profile's job state (last run time, last status, last delivery error, next run time), never from the Inbox. Each bot row SHALL show a compact line such as "3 jobs · last checked 11:55 AM · next 3:55 PM"; expanding lists each job with those fields.

#### Scenario: Diff-gated job with no new report
- **WHEN** a job ran at 11:55 AM, found no change, and filed nothing
- **THEN** the row shows it as healthy with "last checked 11:55 AM" and no Reports row is created

#### Scenario: Delivery error
- **WHEN** a job's last delivery failed
- **THEN** it is treated as a failure and follows the retry-pending and retry-failed rules

### Requirement: Retry classification
A job failure SHALL be classified as retry pending when the job's consecutive failure count is one and its next run is scheduled, and as retry failed when the count is two or more. The classification rule SHALL be defined in one place and covered by tests.

#### Scenario: Two consecutive failures
- **WHEN** a job's consecutive failure count reaches two
- **THEN** the failure is classified retry failed and moves to Needs you

### Requirement: Collapsed by default when healthy
When Needs you is empty, In flight SHALL render collapsed to one line per bot, and Reports SHALL remain visible.

#### Scenario: Healthy page
- **WHEN** nothing needs Mason
- **THEN** In flight shows four single-line rows and Reports are visible below
