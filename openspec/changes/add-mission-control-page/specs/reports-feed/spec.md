# Spec Delta

## Purpose
The Reports section: a list of scheduled-job reports filed in the native Inbox, openable in place, with a way to continue the conversation with the bot that wrote each one.

## ADDED Requirements

### Requirement: Reports come only from the native Inbox
Reports SHALL be the items the native Inbox lists for each profile. The plugin SHALL NOT keep its own report store, SHALL NOT re-file or copy items, and SHALL NOT replace the native Inbox page.

#### Scenario: Same item in both places
- **WHEN** a cron run files an Inbox item
- **THEN** the same item appears in Reports and in the native Inbox with the same read state

### Requirement: Only runs that had something to say
Reports SHALL show only runs that filed an Inbox item. It MUST NOT show rows for quiet runs, and MUST NOT synthesize "no changes since last run" entries. A run that failed SHALL NOT appear in Reports, because its home is In flight or Needs you.

#### Scenario: Diff-gated job
- **WHEN** a job's output did not change and no item was filed
- **THEN** no Reports row exists for that run

#### Scenario: Failed run
- **WHEN** a run failed
- **THEN** no Reports row is shown for it and it is not cross-referenced from Reports

### Requirement: Unread first with clear unread state
Unread reports SHALL be listed first, newest first, then read reports. An unread report SHALL show a bold title and a dot together, never the dot alone. Each row SHALL show job name, bot, and delivery time in the page time format, and nothing else: the report text (the full text, or the preview when the transcript is unavailable) SHALL appear only in the expanded section, exactly once.

#### Scenario: Mixed list
- **WHEN** two reports are unread and three are read
- **THEN** the two unread appear first with bold titles and dots

### Requirement: Open in place
Activating a report SHALL expand it in place to its full text (or its preview and "Open thread" when the gateway cannot read the transcript without attaching), mark it read through the Inbox read state, and show Mark unread and Archive controls. Read state SHALL be the Inbox's own, shared with every client.

#### Scenario: Open a report
- **WHEN** Mason opens "Daily Executive Briefing"
- **THEN** it expands in place, becomes read, and the native Inbox shows it as read

### Requirement: Continue the conversation
An open report SHALL offer a reply box labeled "Continue with <bot>", empty with placeholder text only (for example "Reply to default…"), and an "Open thread →" control. Sending SHALL continue the run's own session so the reply goes to the thread the report started. Send SHALL appear only once text is typed.

#### Scenario: Reply to a report
- **WHEN** Mason types "dig into item 3" and sends
- **THEN** the text is submitted to the report's session, which becomes an ordinary interactive chat with the bot that wrote it

#### Scenario: Reply box starts empty
- **WHEN** a report is opened
- **THEN** the reply box contains no text and no Send button is shown

#### Scenario: Run still executing
- **WHEN** the report's run has not finished
- **THEN** reply is disabled with an explanation and "Open thread →" remains available

### Requirement: Archive
The Inbox has no archive state, so Archive SHALL mark the report read and hide it from this page's list using the plugin's server-side state file (so phone and desktop agree). It SHALL NOT delete the session or change the native Inbox, where the report stays listed as read. A "Show archived" control SHALL restore hidden reports.

#### Scenario: Archive
- **WHEN** Mason archives a report
- **THEN** it leaves the page list, is marked read, and remains in the native Inbox

#### Scenario: Restore
- **WHEN** Mason turns on "Show archived"
- **THEN** archived reports reappear and can be unarchived
