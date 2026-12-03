# Spec Delta

## Purpose
How Mission Control obtains its data and performs actions: the sources and calls it may use, the guarantee that rendering never writes or calls a model, the narrow allow-list of write actions, and how it behaves when a source is down.

## ADDED Requirements

### Requirement: Permitted read sources
The page SHALL read only from: the shared kanban database (tasks, links, events, runs), each profile's scheduled-job state file, and per-profile gateway calls `inbox.list`, `approval.pending`, and session listing. It SHALL NOT create or use any database or file of its own for page data.

#### Scenario: Data inventory
- **WHEN** the plugin is reviewed
- **THEN** every read maps to one of the permitted sources and no plugin-owned data store exists

### Requirement: Read paths cannot write
Every read path SHALL open the kanban database in read-only mode, SHALL read job-state files without locking or rewriting them, and SHALL use only list or get gateway calls. A read request MUST NOT modify any file, row, session, or read state.

#### Scenario: Read-only filesystem
- **WHEN** the backend read routes run against a database file and job-state files made read-only
- **THEN** they return data and no file content, mtime, or hash changes

#### Scenario: Static guarantee
- **WHEN** a GET route can reach a write call
- **THEN** the build's static check fails

### Requirement: No model calls to render
Rendering and refreshing the page MUST NOT invoke any language-model, embedding, or other generative provider. The headline and every summary line SHALL come from templates and counts.

#### Scenario: Provider call count
- **WHEN** the page renders and refreshes ten times in a test with provider requests counted
- **THEN** the count is zero

### Requirement: Allow-listed write actions only
The only writes the plugin MAY cause are: answer a blocked card (a decision comment plus unblock), accept or request changes on a review card, `approval.respond`, `clarify.respond`, `inbox.read` (mark read or unread), and `prompt.submit` to continue a report. Each SHALL be a user-initiated action that delegates to the same core function or gateway method the native UI uses.

#### Scenario: Unlisted write
- **WHEN** code attempts any other mutation
- **THEN** the test suite fails

#### Scenario: Stale action
- **WHEN** Mason acts on a card that is no longer blocked with the same block event as shown
- **THEN** the backend refuses with a conflict, the page refreshes, and nothing is written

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
- **WHEN** a profile's job-state file is missing
- **THEN** that bot's cron line shows "job state unavailable" and the headline does not claim healthy

### Requirement: Single installable package
The plugin SHALL ship as one package containing the Python backend and the desktop/web half, installable from the public repository, with both halves disabled until the user enables them.

#### Scenario: Fresh install
- **WHEN** the package is installed
- **THEN** nothing loads until the user enables the desktop half and lists the plugin in `plugins.enabled`
