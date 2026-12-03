# Spec Delta

## Purpose
How Mission Control obtains its data and performs actions: the sources and calls it may use, the guarantee that rendering never writes or calls a model, the narrow allow-list of write actions, and how it behaves when a source is down.

## ADDED Requirements

### Requirement: Permitted read sources
The page SHALL read only from: the shared kanban database (tasks, links, events, runs), each profile's scheduled-job state file, the plugin's own state file, and per-profile gateway reads that never attach a viewer: `inbox.list`, `session.active_list`, `approval.pending`, `runtime.describe`, and `session.transcript` (for an opened report only). Page data SHALL NOT be copied into any database or file of the plugin.

#### Scenario: Data inventory
- **WHEN** the plugin is reviewed
- **THEN** every read maps to one of the permitted sources, and the only plugin-owned persistent data is the state file

#### Scenario: Clarify polling
- **WHEN** a clarify prompt was raised while the page was closed or without a socket
- **THEN** the next poll finds the session in `session.active_list` with status waiting and no pending approval, and shows it as a Clarify item with "Open thread" (the question text only when a `clarify.request` event was received), without attaching to the session

#### Scenario: Reads never attach
- **WHEN** the page renders or refreshes
- **THEN** it never calls `session.resume` or `session.events.since`, because both change session or connection state (`docs/research/gateway-contracts.md`, Part B)

### Requirement: Plugin state file
The plugin SHALL keep its own small state in exactly one JSON file at `<root hermes home>/plugin-data/hermes-mission-control/state.json`, resolved from the root Hermes home (not the active profile's home) so every device and profile selection sees the same file. It holds only Mason's snoozes, archived-report keys, and last-visit time. The browser SHALL NOT keep any of this state.

#### Scenario: Phone and desktop agree
- **WHEN** Mason snoozes an item or archives a report on one device
- **THEN** another device shows the same state on its next refresh

### Requirement: State writes are allow-listed, validated, and atomic
The state file SHALL be written only by the backend's state route, one allow-listed operation per call, validated against a schema (unknown keys and oversized values refused), and replaced atomically: write a temporary file in the same directory, flush and fsync, then rename over the old file. A missing, unreadable, or invalid file SHALL be treated as empty, labeled on the page, and never block rendering.

#### Scenario: Atomic replace
- **WHEN** a write is interrupted partway
- **THEN** the previous state file is intact and no partial file is read

#### Scenario: Corrupt state file
- **WHEN** the state file contains invalid JSON
- **THEN** the page renders with no snoozes or archives, labels "saved state unreadable", and a later write replaces it with valid content

### Requirement: Read paths cannot write
Read paths SHALL open the kanban database read-only: SQLite `mode=ro`; if that cannot open the file, a normal connection with `query_only` on; if that fails too, `immutable` only when no WAL file exists; else a labeled gap. They SHALL read job files without locking or rewriting them and use only gateway reads that never attach. A read MUST NOT change any database content, file, row, session, or read state.

#### Scenario: Read-only filesystem
- **WHEN** the backend read routes run against a database file and job-state files made read-only
- **THEN** they return data, the database and job-state files keep their content, mtime, and hash, and the only new files are SQLite's own WAL side files

#### Scenario: Idle database without WAL files
- **WHEN** the database was checkpointed and closed, so no WAL files exist, and `mode=ro` is refused (as on macOS)
- **THEN** the read uses the `query_only` connection (or `immutable` in a read-only directory), returns the board, any write through that connection is refused, and the main database file is unchanged

#### Scenario: Database with a live writer
- **WHEN** a writer holds the database open with committed rows still in its WAL file
- **THEN** the read connection sees those rows, `immutable` is never used, and the main database file is unchanged

#### Scenario: Static guarantee
- **WHEN** a GET route can reach a write call
- **THEN** the build's static check fails

### Requirement: No model calls to render
Rendering and refreshing the page MUST NOT invoke any language-model, embedding, or other generative provider. The headline and every summary line SHALL come from templates and counts.

#### Scenario: Provider call count
- **WHEN** the page renders and refreshes ten times in a test with provider requests counted
- **THEN** the count is zero

### Requirement: Allow-listed write actions only
The only writes the plugin MAY cause are: answer a blocked card (decision comment plus unblock), reply to a blocked card (comment only), accept or request changes on a review card, `approval.respond`, `inbox.read`, `prompt.submit` to continue a report, and the update of its own state file. Each SHALL be user-initiated, except the last-visit update.

#### Scenario: Last-visit update
- **WHEN** Mason leaves the page or the tab becomes hidden (visibilitychange, with pagehide as a backup)
- **THEN** the last-visit time is sent, and if it never fires the previous baseline stays

#### Scenario: Reply without deciding
- **WHEN** Mason sends a reply on a blocked card
- **THEN** only a comment is added and the card stays blocked

#### Scenario: Report full text
- **WHEN** a report's full text is needed for the opened item
- **THEN** it is read through `session.transcript` (which never attaches) when the gateway lists the `session-transcript-v1` capability, and otherwise the 280-character preview is shown with "Open thread"

#### Scenario: Unlisted write
- **WHEN** code attempts any other mutation
- **THEN** the test suite fails

#### Scenario: Stale action
- **WHEN** Mason acts on a card that is no longer blocked with the same block event as shown
- **THEN** the backend refuses with a conflict, the page refreshes, and nothing is written

### Requirement: Writes use public Hermes verbs
Card actions SHALL go through the public `hermes kanban` command-line verbs (`comment`, `unblock`, `complete`, `reopen-review`), and session actions through the gateway methods the native UI uses. The backend MUST NOT import Hermes-internal kanban modules or write SQL, so that `hermes plugins validate` reports no private-import warning.

#### Scenario: Review accept
- **WHEN** Mason accepts a review card
- **THEN** the backend runs `hermes kanban complete` for that card and writes nothing by any other path

### Requirement: Profile coverage and identity
The page SHALL cover profiles default, ops, dev, and librarian, taken from the registered profile routes, and SHALL attribute every item to its bot. A profile that has no route or is unreachable SHALL be reported as unavailable on its In-flight row.

#### Scenario: Unreachable profile
- **WHEN** the librarian gateway is down
- **THEN** its row shows "unavailable" with the time of the last good data, its reports are omitted, and other sections still render

### Requirement: Refresh behavior
The page SHALL load all sections within one request cycle, refresh on a polling interval of no less than 15 seconds through the app's shared query client, and refresh immediately on relevant gateway events when the socket is available. Polling SHALL work alone when sockets are unavailable.

#### Scenario: Socket unavailable
- **WHEN** the live socket is a no-op (OAuth remote)
- **THEN** the page still updates by polling

### Requirement: Failure labeling
When any source fails, the affected section SHALL show a labeled gap with the source name and last good time, and totals and the headline MUST NOT present counts as complete.

#### Scenario: Missing job file
- **WHEN** a profile has no job-state file (`cron/jobs.json` does not exist)
- **THEN** that bot's cron line shows "no scheduled jobs", it is not a gap, and the headline may still claim healthy

#### Scenario: Unreadable job file
- **WHEN** a profile's job-state file exists but cannot be read or parsed (permission denied, corrupt JSON, unknown shape)
- **THEN** that bot's cron line shows "job state unavailable" and the headline does not claim healthy

### Requirement: Single installable package
The plugin SHALL ship as one Hermes unified package (`plugin.yaml`, `dashboard/manifest.json`, `dashboard/plugin_api.py`, `desktop/plugin.js`) installable from the public repository, SHALL pass `hermes plugins validate` with zero failures and zero warnings, and SHALL have both halves disabled until the user enables them.

#### Scenario: Fresh install
- **WHEN** the package is installed
- **THEN** nothing loads until the user enables the desktop half and lists the plugin in `plugins.enabled`
