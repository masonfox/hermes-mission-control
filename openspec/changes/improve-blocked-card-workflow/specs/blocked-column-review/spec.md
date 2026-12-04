# Spec Delta

## Purpose
Wake the LLM groomer only for a real anomaly, now that the ladder owns age.

## ADDED Requirements

### Requirement: Snapshot excludes age buckets and departures
The monitor snapshot SHALL NOT include age-bucket text and SHALL NOT change when a card merely leaves the blocked column. It SHALL still change for: a new blocked card, a changed block reason, a new comment after the block, a loop signal (three or more block events since the last unblock), and a silent-wait line.

#### Scenario: Bucket crossing
- **WHEN** an unchanged card moves from the 6-24 h bucket to 1-3 d
- **THEN** the snapshot output is identical and the cron run is suppressed

#### Scenario: Card leaves
- **WHEN** a card is unblocked and nothing else changes
- **THEN** the run is suppressed

#### Scenario: New reason
- **WHEN** a blocked card's reason changes
- **THEN** the snapshot changes and the groomer runs

### Requirement: Groomer scope
The groomer prompt SHALL classify RESOLVED, WAITING, NEEDS-DECISION and LOOPING for changed cards only and SHALL NOT report age.

#### Scenario: Old but unchanged
- **WHEN** a well-formed ask is 3 days old and unchanged
- **THEN** the groomer is not woken; the ladder handles reminders

### Requirement: Measured outcome
After two weeks the share of groomer wakes that reply `[SILENT]` or report no change SHALL be reported against the baseline (2 of 20 wakes silent, 17 of 37 ticks suppressed).

#### Scenario: Report
- **WHEN** the two-week review runs
- **THEN** it states wakes, suppressed ticks and silent replies for both periods
