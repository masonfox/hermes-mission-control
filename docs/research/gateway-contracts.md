# Gateway contracts and `session.resume` side effects

Source: Hermes Agent v0.23.6, commit `a6d60eda2a` (local checkout `%LOCALAPPDATA%\hermes\hermes-agent`, same commit as the Mac mini). Read-only source investigation; no RPCs were sent. Paths below are relative to the repo root.

## 0. Which server answers Mission Control

There are two implementations of the method names:

- **Canonical session authority** (`gateway/session_controls.py::AuthorityConnection`, wire `hermes-gateway-v1`). The Desktop and the Webapp talk to this one. `inbox.list`, `inbox.read`, `clarify.respond`, `session.detach` and `session.transcript` exist only here (`tui_gateway/contracts/canonical.py` header, lines 1-8). Spike S2 got `ok` from `inbox.list`, which confirms the page is on the canonical wire.
- **Legacy TUI sidecar** (`tui_gateway/methods_*.py`, contracts in `tui_gateway/contracts/sessions.py` and `prompt_voice.py`). On an authority-backed WebSocket, every `session.*`, `prompt.*` and `message.*` verb is kept off the sidecar except `session.most_recent`, `session.active_list` (fallback only), `session.events.stats` and `session.foreign.*` (`tui_gateway/ws_legacy_fallback.py:32-36, 53-62`). The sidecar contracts are noted below only where they differ.

**The page reaches the gateway through the Desktop renderer's own client, not a raw socket.** `host.request` / `host.requestProfile` are "the same JSON-RPC the app itself uses" (`website/docs/developer-guide/desktop-plugin-sdk.md:1471`). On a canonical dial that client wraps every call in an adapter (`apps/desktop/src/api/client.ts`, `apps/desktop/src/api/canonical-protocol.ts`). Several behaviours in this document come from that adapter, not from the gateway. The Webapp runs the same Desktop renderer (`gateway/session_inbox.py:44-46`).

---

## Part A: contracts

### `inbox.list` (canonical only)
- Params: `InboxListParams(ProfileParams)`: `{profile?: str, limit: int = 50}` (`tui_gateway/contracts/canonical.py:510-512`). Handler limit is an integer from 1 to 200, otherwise `invalid_params` (`gateway/session_inbox.py:33, 85-91`). Needs `session:read`.
- Result: `{items: InboxItem[], unread_count: int}` (`canonical.py:526-528`), with `InboxItem = {session_id, job_id, job_name, delivered_at: float, preview, unread: bool, running: bool}` (`canonical.py:514-523`).
- How it is built (`gateway/session_inbox.py:57-82`): the store returns the newest 200 rows whose `model_config` carries the `cron_inbox` marker. For each row:
  - `job_id`, `job_name`, `delivered_at` and `preview` come from the marker, which `cron/inbox.py:98-113` (`file_run`) stamps at delivery: `{job_id, job_name, delivered_at: time.time(), preview: first 280 chars}`. The marker sits on the run's live tip row, and `last_read_at` is set to 0 (unread).
  - `unread` is `summary.unread`, meaning activity newer than the `last_read_at` watermark (`persistence/sqlite/conversation/_store/sessions.py:1057-1063`). For a continued item, `unread` is true only after an explicit mark-unread (`last_read_at == 0`, `session_inbox.py:62-66`).
  - `running` is `record.ended_at is None and not continued` (`session_inbox.py:70`).
  - The list is sorted by `delivered_at` descending, and `unread_count` counts the whole 200-row window (`:79-82`).
- **Inbox item to cron job and delivery time:** `item.job_id` is the `jobs.json` job id, `item.delivered_at` is the delivery epoch in seconds, and `item.session_id` is that fire's run session. The id is deterministic: `local_session_id(profile, cron principal, cron_request_id(job, execution))` (`gateway/session_cron.py:123-124`). There is one item per fire.

### `inbox.read` (canonical only), including mark-unread
- Params: `{profile?, session_id: str, read: bool = true}` (`canonical.py:535-538`). Result: `{session_id, unread: bool}` (`:540-542`). Needs `session:control`. It returns `not_found` when the session is not an inbox item (`session_inbox.py:94-107`).
- **There is a mark-unread:** `read: false` writes `last_read_at = 0` across the lineage (`_store/sessions.py:1051-1054`). The Desktop's native Inbox calls `inbox.read` explicitly when it opens an item (`apps/desktop/src/app/inbox/index.tsx:95-105`). Opening, resuming or reading a session never marks it read (see Part B).
- The only writers of `last_read_at` in the codebase are `inbox.read`, REST `PATCH` (`gateway/platforms/api_server.py:2667`), the `session.mutate` `unread` key (`persistence/sqlite/authority/_mutation.py:150`) and `cron/inbox.py:112`.
- The Desktop refreshes the inbox on `sessions.changed`, not on `cron.changed` (`apps/desktop/src/store/inbox.ts`, `watchInbox`). Filing writes `state.db`, which fires `sessions.changed`.

### `session.active_list` (canonical)
- Params: `{profile?, current_session_id?}`. Any other key gets `invalid_params` (`gateway/session_active_list.py:27-31`).
- Result: `{sessions: SessionActiveItem[]}`, with item fields `{current, id, session_key (= id), last_active, started_at, message_count, model, preview (always ''), title, source, status}` (`session_active_list.py:43-47`; contract `tui_gateway/contracts/sessions.py:271-289`).
- `status` (`session_active_list.py:15-24`):
  - `waiting`: running and an approval or clarify is pending, or a server request (batch clarify, sudo, secret, vault) is open.
  - `working`: running with nothing pending.
  - `starting`: an admission is queued.
  - `idle`: otherwise.
- Population: every live session in `authority.sessions` except internal sources `kanban`, `tool` and `oneshot` (`persistence/conversation/sessions.py:131`), and except sessions that are "closed and unviewed" (`gateway/session_local_close.py:20-27`). **A session with any subscribed viewer is never "closed"** (`if live is None or live.subscribers ... return False`). Part B depends on this.
- Side note: `_status` calls `live.controls.snapshot()`, which prunes stale prompts and publishes `*.settled` for them (`gateway/session_pending_controls.py:63-74`). This is harmless cleanup, but it is not strictly read-only.

### `session.list` (canonical)
- Params (`CanonicalListParams`, `tui_gateway/contracts/canonical_sessions.py:178-194`): `{profile?, scope: 'live'|'stored' = 'live', limit: 1..200 = 200, title?, include_hidden=false, workspace?, picker=false, query?, cursor?}`. **The default scope is `live`.** Stored history needs `scope: 'stored'`. `title` cannot be combined with `scope`, `workspace` or `picker` (`gateway/session_controls.py:622-640`).
- Row (`CanonicalSessionListRow`, `canonical_sessions.py:196-219`): `{session_id, id, title, source, started_at, message_count, running, model?, resolved_id?, root_title?}`. With `picker: true` it also has `{preview, last_reply, cwd, git_branch, workspace, last_active_at, pinned}`.
- **There is no inbox or cron marker field and no `profile` field.** The profile is the one the request was routed to. Cron runs carry `source: 'cron'` (`gateway/session_listing.py:14-15`). Inbox membership is known only through `inbox.list`.
- Live scope uses the same "closed and unviewed" filter as `active_list`, and drops hidden or archived rows unless `include_hidden` (`session_controls.py:663-672`).
- Sidecar shape, for reference only: `{id, resolved_id?, title, preview, started_at, message_count, live_message_count?, source, _lineage_root_id?}` (`tui_gateway/contracts/sessions.py:227-246`).

### `approval.pending` (canonical: `gateway/session_ancillary.py:201-223`)
- Params: `{session_id, profile?}`. Returns `not_found` if the session is not currently in `authority.sessions`: "cold adoption belongs to session.resume" (`:212-213, 226-233`). Needs `session:read`.
- Result: `{approvals: [{request_id, command, description, choices, allow_permanent}]}`. It reads `live.controls.pending` and **filters to `kind == 'approval'`**, so clarify prompts are not included. Commands are redacted at registration (`session_pending_controls.py:19-39`).
- It does not attach, write or emit events. It is side-effect free apart from `authorize` (Part B, item 12).

### `approval.respond` / `clarify.respond` (canonical)
- `approval.respond` params are exactly `{session_id, execution_generation: int, prompt_id, choice}`, where `choice` is one of the prompt's `choices` (`once`, `deny`, `session`, `always`). `clarify.respond` params are exactly `{session_id, execution_generation, prompt_id, answer}`, and an empty answer means skipped (`gateway/session_controls.py:1029-1039`; contracts `canonical_sessions.py:329-332`, `canonical.py:436-448`).
- Result: `{status: 'resolved'|'already_resolved', prompt_id}` (`canonical.py:443-445`).
- **The responder must be an attached viewer:** `if actor not in live.subscribers.values(): raise AuthorityRefusal("permission_denied")` (`gateway/session_authority.py:1136-1150`). Capabilities `session:approve` / `session:respond`.
- Through the Desktop client:
  - `approval.respond` and `clarify.respond` are in `ATTACH_REQUIRED`. The client **auto-sends `session.resume {defer_history: true, omit_messages: true}`** if this connection has not attached the session yet (`apps/desktop/src/api/client.ts:53-64, 538-552`).
  - The adapter then needs the prompt in its registry, with a generation that matches. It learns prompts from the resume snapshot or from `approval.request` / `clarify.request` events. Otherwise it throws "Prompt is stale or unavailable; reconnect before responding" (`canonical-protocol.ts:569-581`).
  - It accepts `request_id` or `prompt_id`, plus `choice` or `answer`.
- Sidecar `approval.respond` is different: `{choice?, all?, request_id?, reason?}` → `{resolved: int}` (`prompt_voice.py:333-348`).

### `prompt.submit` (canonical)
- Params (`CanonicalSubmitParams`, `canonical_sessions.py:248-274`): `{session_id, text, submission_id?, input_id?, queued?, attachments?, finite?, unattended?, surface?, voice_context?, interrupted?, voice_turn?, display_kind?: 'hidden', title_preview?, turn_author?, api_text?, model_override?, clarify_batch?}`.
  - The handler **requires** a non-empty `submission_id` or `input_id` (`session_controls.py:911-920`). The Desktop adapter fills in a random `submission_id` when it is missing (`canonical-protocol.ts:220`). Pass a stable one so a retry is idempotent.
  - Like respond, it **requires that the connection is subscribed**: `if ref.session_id not in self.subscriptions: raise AuthorityRefusal('permission_denied')` (`session_controls.py:913-914`). The Desktop client auto-resumes for it (`ATTACH_REQUIRED`).
- Result: `AdmissionStatus` `{admission_id, ref: {profile_id, session_id}, sequence, status: queued|started|unknown|terminal, outcome, authority_epoch, execution_generation}` or `{voice_stopped: true}` (`canonical.py:31-43`, `canonical_sessions.py:283-286`). The outcome arrives through `prompt.receipt` or events.
- **`surface` value:** the only accepted values are `hud` and `voice-live` (`gateway/session_surface.py:18, 35-36`). Mission Control must omit it. The "gui" identity used for inbox continuation is **not a request parameter**. It is derived from the transport: Desktop's `desktop_local` declaration, or the operator capability on a dashboard (Webapp or remote Desktop) socket. A CLI or TUI native ticket is `cli` (`gateway/session_inbox.py:42-54`). Only `gui` may continue (`CONTINUE_SOURCES = {'gui'}`, `:32`).
- **Continuing a finished inbox run:** `submit` calls `continue_if_inbox` before admission (`session_controls.py:853-854`). When the tip has `ended_at` set, carries the marker and still has the stored `cron` policy, the run's policy is re-resolved once as a fresh `gui` chat. This is a policy generation commit, clears the stored system prompt and tools pin, and stamps `cron_inbox_continued` (`gateway/session_inbox.py:110-178`). It happens inside `prompt.submit`. A prior `session.resume` is needed only for the subscription, and the Desktop client sends that resume itself.
- **A still-running run is read-only.** The submit is admitted to the FIFO and later settles failed with `error_surface.code == 'cron_session_read_only'` (`gateway/session_cron.py:293-307`). A finished item submitted from a non-gui surface gets the same result.

### `session.resume` (canonical)
- Params (`CanonicalResumeParams`, `canonical_sessions.py:61-77`): `{profile?, session_id = '', title?, latest?: 'cli'|'tui', workspace?, source?, editor?, api_key?, defer_history = false, omit_messages = false, cols?, display_projection = false}`. Unknown keys are refused `invalid_params` before the handler (`session_controls.py:384-389`). The sidecar keys `lazy`, `eager_build`, `inline_images` and `close_on_disconnect` are **not** accepted (the adapter strips `lazy`, `canonical-protocol.ts:414-418`).
- Result (`CanonicalSnapshot`, `canonical_sessions.py:151-175`, built at `session_controls.py:780-792`): `{session_id, stored_session_id, messages ([] when omitted), messages_omitted?, display_messages?, message_count, running, authority_epoch, replay_epoch, last_sequence, subscription_id, revision, execution_generation, pending: CanonicalPendingAdmission[], prompts: CanonicalPendingPrompt[], info, pending_connection?, todo_state?, open_requests?: OpenRequestEntry[]}`.
  - `CanonicalPendingPrompt = {kind: 'approval'|'clarify', prompt_id, execution_generation, choices, command?, description?, edit?, question?, multi_select?, timeout_s?}` (`canonical_sessions.py:108-119`).
  - `OpenRequestEntry = {id, method, params}` (`tui_gateway/contracts/sessions.py:20-27`). These are owner→viewer server requests still open: batch `clarify`, `sudo`, `secret`, vault and setup cards (`gateway/session_server_requests.py:137-146`).
- **`pending_approval` is not on the canonical wire.** The Desktop adapter synthesizes it. `snapshotResult` adds `pending_approval` (the first approval prompt), `pending_clarify` (the first clarify prompt), and merges every prompt into `open_requests` as `{id: prompt_id, method: 'approval'|'clarify', params}` (`canonical-protocol.ts:762-777`). A non-batch clarify is a *prompt*, not an `open_request`. A batch clarify (`clarify_batch: true` on the submit; the Desktop sets it when the owner advertises `clarify-batch-v1`, `client.ts:466`) is an `open_request` with `method: 'clarify'` and `params.questions[]` (`server_requests.py` contract lines 36-62).
- **A report's full text:** `omit_messages: true` returns `messages: []`, so resume does not give the text. Use `session.transcript` (below).
- Sidecar `session.resume` (`tui_gateway/methods_session.py:945-975`) is a different, heavier path that builds an agent and may schedule an auto-continue turn (`:938-941`). Mission Control does not reach it on an authority socket.

### `session.transcript` (canonical, the non-attaching read)
- Params: `{session_id, profile?, subagent_id?, cursor?, limit: 1..500 = 100, order: 'oldest'|'latest' = 'oldest', inline_images = false}`. Result: `{session_id, rows: StoredTranscriptRow[], next_cursor, reset, ...}` (`tui_gateway/contracts/canonical_stored_reads.py:15-81`).
- A row is a `TranscriptMessage` (`role, text, content, timestamp, row_id, ...`, `contracts/common.py:170-188`) with `row_kind: 'message'|'compaction'`. A page is at most 2 MiB. An over-large single row is cut and marked `truncated`.
- The doc string states: "Never attaches the caller." Feature-detect it with `runtime.describe` capability `session-transcript-v1` (`session_controls.py:608`). The Desktop adapter passes unknown verbs through unchanged (`canonical-protocol.ts:202-222`).

### `session.detach` (canonical)
- Params: `{session_id, subscription_id, end_reason?}`. Result: `{session_id, subscription_id, detached: bool}` (`canonical.py:380-394`). A stale subscription answers `detached: false` (`session_controls.py:802-826`).

### Events

Envelope (`gateway/session_events.py:79-81`):

```
{method: 'event', params: {type, session_id, payload, replay_epoch, seq, authority_epoch?, execution_generation?, admission_id?}}
```

| Event | Payload | Source |
|---|---|---|
| `approval.request` | `{kind: 'approval', prompt_id, execution_generation, command (redacted), description (redacted), choices, edit?, timeout_s?}` | `session_pending_controls.py:19-39` |
| `clarify.request` | `{kind: 'clarify', prompt_id, execution_generation, question, choices, multi_select, timeout_s?}` | `:41-52` |
| `approval.settled` / `clarify.settled` | `{prompt_id, execution_generation}` | `:72-73, 94-95` |
| `approval.cancelled` (sidecar broadcast) | `{session_id, stored_session_id, reason, cancelled_count, request_ids}` | `tui_gateway/contracts/events.py:587-604`, emitted by `tui_gateway/session_lifecycle.py:639`. The canonical owner signals settlement through `*.settled` instead. |
| `cron.changed` | `{}` (`ChangeSignalPayload`) | `events.py:885-889`. Fired when `cron/jobs.json` mtime moves, on edits **and** scheduler ticks, for the watcher's launch home only (`tui_gateway/change_watcher.py:58-59, 486`). `sessions.changed` covers every served profile's `state.db` (`:288-298`). |

**Delivery is per session.** `approval.request`, `clarify.request` and the `*.settled` events go out through the session's `event_stream.fanout`, which reaches **only transports attached to that session** (`session_events.py:101`). Nothing broadcasts them across sessions. `host.onEvent` therefore sees them only for sessions this Desktop or Webapp connection is attached to. The `*.changed` signals are global broadcasts.

### Telling whether an inbox run is still executing
- Primary: `InboxItem.running` (`ended_at is None and not continued`, `session_inbox.py:70`). The scheduler ends the row in `run_job`'s `finally` (`cron/scheduler.py:2094-2102`) **before** the firing tail calls `_deliver_result` and files the item (`cron/scheduler.py:3019`). So `running: true` is normally short-lived, for example a finish deferred behind a timed-out write.
- Secondary, side-effect free: the session's row in `session.active_list` with `status` in `starting`, `working` or `waiting`.
- Disable reply while `running`. A submit would only queue behind the fire and settle `cron_session_read_only`.

---

## Part B: does `session.resume {session_id, omit_messages: true}` have side effects?

**Verdict: it HAS side effects.** It is an *attach*, not a read. Its state changes are listed below. Some are in memory and visible to other clients, some are database writes, and some change agent behaviour. The *read state* (`last_read_at`), the activity clock and presence are proven unchanged, and resume never admits a turn of its own.

Call path, canonical: `AuthorityConnection.dispatch` (`gateway/session_controls.py:331-434`) → `resume` (`:682-792`) → `SessionAuthority.attach` (`gateway/session_authority.py:378-426`).

### (1) Attaches a viewer and changes live state

| # | Effect | Evidence |
|---|---|---|
| 1 | **Registers the connection as a subscriber** and joins the event fanout. From then on, this connection receives every frame of that session (message deltas, tool progress, approval and clarify requests). | `session_authority.py:399` `live.subscribers[subscription] = actor`; `:410` `live.event_stream.fanout.attach(transport)`; `session_controls.py:756` `self.subscriptions[ref.session_id] = snapshot.subscription_id` |
| 2 | **The session becomes "live" in `session.active_list` and in live `session.list` for every client.** A finished inbox run normally appears in neither. While Mission Control holds it, it appears as `idle`, for example in the Desktop's live feed. | `session_local_close.py:23` `if live is None or live.subscribers ... return False` |
| 3 | **Cancels pending closes.** It drops the in-memory pending viewer close (`self.pending_closes.pop`), cancels the orphan-close timer, and **deletes the persisted close record** (a database write). A session the user closed mid-turn would then never be ended or finalized (no `on_session_finalize`, no memory extraction) while Mission Control is attached. | `session_authority.py:401, 403, 423`; `session_viewer_close.py:118-127` |
| 4 | Lifts a viewer-close refusal of background delegations. | `session_authority.py:405` `allow_for_session(...)  # a closed session's work may start again` |
| 5 | **Changes clarify behaviour.** With a viewer holding `session:respond` attached, an automation turn (`local_automation_v1`: Bot Chat DM, plugin or heartbeat injection) *asks* the clarify and waits. With no viewer, it declines immediately. | `gateway/session_local.py:115-140` |
| 6 | On a fresh attach (not a re-poll on an existing attachment), fires the plugin hook `on_session_open`. The session's next claimed turn waits for it (5 s by default). | `session_controls.py:751-768`; `gateway/session_open.py:1-10, 140-150` |
| 7 | On every resume of a LOCAL session, re-syncs the process-wide shell-hook registry from config. | `session_controls.py:764-766`; `gateway/session_policy.py:824-840` |
| 8 | Can publish a low-disk `notification.show` into the session stream (tui/gui-policy sessions) and use up that profile's once-per-window notice. | `session_controls.py:758, 794-800`; `gateway/run_housekeeping_disk.py:74-108` |
| 9 | `controls.snapshot` prunes stale prompts and publishes `*.settled` events for them. `active_list` does the same. | `session_authority.py:413`; `session_pending_controls.py:63-74` |
| 10 | If a deferred model pick awaits confirmation, re-asks it and schedules the drain. | `session_authority.py:425`; `gateway/session_deferred_pick.py:42-50` |
| 11 | No agent is built on the canonical path. The resident agent belongs to the owner. The live entry and route are restored into memory: `authorize` → `restore_local_session`. Every session-addressed read does this too. | `session_authority.py:228-256`; `gateway/session_local_recovery.py:238-301` |

### (2) Read state: unchanged (proven)
- `last_read_at` is written only by the callers enumerated in Part A. None is on the resume path.
- `unread` = `last_active > last_read_at` (`_store/sessions.py:1057-1063`). `last_active` is the larger of `last_activity_at` and the newest message timestamp (`_store/sql_common.py:162-178`). `last_activity_at` is moved only by agent activity: `touch_session_activity` (`_store/sessions.py:601-622`), called from `agent/activity_tracking.py:103` and worker executions. Resume writes neither messages nor activity.
- Presence (who is "at" a session, used by the phone-quiet logic) is not touched: `INPUT_METHODS` excludes resume, "opening a window is not being at it" (`gateway/session_presence.py:39-43, 117-121`).

### (3) Turns: none of its own
Resume admits no input. It can *kick the drain* for work that is already queued, through the policy-refresh publish `authority._schedule(ref)` (`session_policy_refresh.py:289-304`) or a deferred-pick re-ask (#10). The `on_session_open` plugin may run arbitrary plugin code (#6).

### (4) Policy re-resolution
- On the **first** attach per connection, `refresh_resumed_policy` re-derives toolsets, MCP servers, `terminal.backend`, `max_turns`, checkpoints and the reasoning default from the current profile config. When anything moved, it **commits a new policy generation to `state.db`** and publishes to other viewers. If the terminal moved, it drops the terminal environment (`session_controls.py:739-743`; `session_policy_refresh.py:1-9, 244-263, 203-241, 289-304`).
- The model and provider route are kept. Approval or permission policy is not re-resolved.
- It is **skipped for an uncontinued inbox run**: `if old.ignore_user_config or old.source not in SURFACES: return None`, and the `cron` source is not in `SURFACES` (`session_policy_refresh.py:148-150`; `session_policy.py:87`). It **does apply** to a *continued* inbox item, which is now `gui`, and to any Desktop, TUI or CLI chat.

### (5) Database and file writes, conditional

| Write | When | Evidence |
|---|---|---|
| Policy refresh commit | (4) above | |
| Delete of a persisted viewer-close record | #3 | |
| Legacy local-row adoption | Rows without a binding receipt only; not cron/inbox rows, which have receipts | `session_controls.py:715-717` → `session_local_migration.py:45-61` (`adopt_legacy_session`) |
| Compression catch-up adoption | Any session-addressed RPC, not only resume | `session_controls.py:388-393`, `session_local_adoption.py:52-69`, `session_local_recovery.py:216-218` |

`updated_at`, `last_activity_at` and `last_read_at` are **not** touched.

### (6) Events to other clients
- `*.settled` for pruned prompts (#9).
- `notification.show` (#8).
- `session.updated` / pending republish after a policy refresh (4).
- The session's appearance in other clients' live lists (#2) is observable state, not a pushed event.

### Detach, and polling every 15 s without detaching
- **Polling.** Repeated resumes on the same connection reuse the subscription: `subscription = next((key ... if member == actor), None) or uuid4` (`session_authority.py:397-399`). Later polls are a "snapshot poll on its attachment", so no `on_session_open` and no policy refresh (`session_controls.py:124-129, 136-139`). Effects #2 to #5, #7 and #9 still hold for every poll or for as long as the attachment lasts.
- **The Desktop client never sends `session.detach`.** There is no call in `client.ts` or `canonical-protocol.ts`; its `attached` set only grows. Every session Mission Control resumes through `host.request` therefore **stays attached to the Desktop's or Webapp's own connection until that socket closes**.
- **Hazard 1: shared actor.** Mission Control and the Desktop UI share one actor on that connection. A Mission Control `session.detach` with the returned `subscription_id` would detach the Desktop's own pane from a session the user has open, because it is the same subscription.
- **Hazard 2: prompt cards in the Desktop UI.** Through the Desktop client, every prompt in a resume snapshot is delivered to the Desktop's own prompt handlers (`adoptAttachedSnapshot` → `deliverCanonicalPrompt`, `client.ts:571-592, 128-185`). Approval or clarify cards for the polled session can surface in the user's Desktop UI. They are deduplicated per prompt id.
- **Plain detach** (no `end_reason`): removes the subscriber and adds the session to `handed_back`. If this was the last viewer of an ACP session, that session is ended (`session_authority.py:438-468`; `session_controls.py:823`).
- **Socket close** (with or without a prior detach): `_teardown` detaches with `orphaned=True` and arms an orphan close for every `handed_back` session (`session_controls.py:1058-1083`). For a session that still has an open row (`ended_at is None`) and no other viewer, the row is **ended (`ws_orphan_reap`) and finalized** after `sessions.orphan_end_grace_s` (300 s by default) (`session_viewer_close.py:201-231`, `hermes_cli/config_defaults.py:2262`). A finished inbox item (`ended_at` set) is not affected. A live chat Mission Control was the last viewer of would be.
- An event backlog overflow on the attached transport drops the subscription and emits `session.replay_gap` (`session_authority.py:410-411, 428-436`).

### Side-effect-free alternatives

**(a) Open requests and pending clarify, without attaching**
- `session.active_list {profile}`: a `status` of `waiting` means an approval, clarify or server request is pending (`session_active_list.py:15-22`). It has no subscription and no writes. The only caveat is the stale-prompt pruning in #9.
- `approval.pending {session_id}` returns approvals only.
- `session.events.since {session_id, last_sequence: 0}` replays the session's retained event ring, including `clarify.request` / `clarify.settled` frames, and returns `open_requests` (batch clarify and other server requests) **without subscribing** (`session_controls.py:828-845`). Caveats:
  - The ring can be truncated (`snapshot_required: true`), so absence of evidence is not proof.
  - It marks the session in this connection's `reconnects` and `replay_cursors`. On the Desktop's shared connection, the user's next open of that session is then treated as a reconnect: no `on_session_open`, and a catch-up from the cursor.
  - Through the Desktop client, the replayed events feed the adapter's prompt registry (`canonical-protocol.ts:661-664`), which is what lets a later `clarify.respond` validate.
- There is **no** single non-attaching RPC that returns the authoritative `prompts` list. `session.control.read` covers goal, loop and heartbeat only (`session_ancillary.py:491-516`). `session.info` covers the policy inventory only.

**(b) A report's full text, without attaching**
- **`session.transcript {session_id, profile, order: 'latest', limit: 20}`**, then the newest `role: 'assistant'` row's `text`.
- It builds no agent, subscribes nobody and writes no row (`gateway/session_stored_reads.py:1-7, 64-87, 497-512`).
- Residual effects, shared with any session-addressed read:
  - The route entry is restored into memory and retires 30 s after the last authorize (`session_retirement.py:18, 112-127`).
  - A one-time compression catch-up may run.
  - A one-time display-index backfill on legacy segments may run (`ensure_display_index`, `session_stored_reads.py:200-206`).
  - None of these changes read state, liveness or listings.
- `session.history {session_id}` (`gateway/session_tui_ops.py:125-140`) is also non-subscribing, but it is unpaged and unbounded. Prefer `session.transcript`.

### Recommended approach

**(i) Clarify discovery polling**
- Do **not** poll `session.resume`, especially not through `host.request`. It attaches the user's own Desktop or Webapp connection to every polled session, permanently for that socket. Polled sessions show up as live everywhere, closes are cancelled, automation clarify behaviour changes, prompt cards can pop in the Desktop UI, and Mission Control cannot safely detach.
- Poll `session.active_list {profile}` every 15 s or more, per profile. For rows with `status: 'waiting'`, call `approval.pending {session_id}`. When that returns nothing (so it is a clarify or a server request), call `session.events.since {session_id, last_sequence: 0}`:
  - Derive open clarifies as `clarify.request` frames with no matching `clarify.settled`, plus `open_requests` entries with `method: 'clarify'`.
  - If `snapshot_required`, show a generic "needs your input" card with **Open thread** instead of the question text.
- Attach only on a user action. When the user answers, `clarify.respond` / `approval.respond` through `host.request` auto-resume and respond. That is an acceptable, user-initiated attach, the same as the Desktop does when a chat is opened.
- `approval.request` / `clarify.request` events reach the page only for sessions this connection is already attached to. Use them as a bonus, not as the discovery mechanism.

**(ii) A report's full text**
- Use `session.transcript` with `order: 'latest'` and a small `limit`, for the opened item only, gated on `runtime.describe` capability `session-transcript-v1`. Fall back to the 280-character preview plus **Open thread** if the capability is missing.
- Do not call `inbox.read` implicitly. Mark read only when the user opens an item, as the native Inbox does.
- For a reply: `prompt.submit {session_id, text, submission_id: <stable uuid>}` with no `surface`, only when `item.running === false`. The Desktop client attaches first, and `continue_if_inbox` converts the run on the owner.

### Implications for the current design (`openspec/changes/add-mission-control-page/design.md`)
- The read contract at line 203 and R1 at line 180 ("`session.resume` with `omit_messages` is an allowed snapshot read"; "clarify prompts are also polled from `session.resume` snapshots") are **not correct**. Resume is an attach with the side effects above. Replace it with the approach in (i) and (ii).
- R2 at line 181 still holds in substance, with three corrections. An explicit resume before submit is unnecessary through `host.request`, because the client auto-attaches. `submission_id` should be stable. `surface` must not be sent.
- `session.list` defaults to the live scope on the canonical wire. Pass `scope: 'stored'` for history.
- Refresh Reports on `sessions.changed`, not only `cron.changed`. `cron.changed` watches only the launch home's `jobs.json`.

---

## Live probe (local gateway, read-only)

**Date:** 2026-12-03. **Target:** this Windows PC's gateway. `hermes gateway status` reported "Gateway is running (PID 39460), running manually". The source is the same commit `a6d60eda2a`.

**Script:** `probe.mjs` (Node 24.20, built-in `WebSocket`, no dependencies), kept in the session scratchpad and not committed.
- It obtains the URL and single-use ticket by spawning `hermes gateway attach --json`, without `--start`, so it only discovers and mints a ticket (`hermes_cli/gateway_runtime_cli.py:51-89`). The ticket expires 30 s after minting and is never printed.
- **Handshake, as the source requires.** It dials `<api_origin>/api/ws` with subprotocols `["hermes-gateway-v1", "hermes-gateway-ticket.<ticket>"]` and requires the server to echo `hermes-gateway-v1` (`hermes_cli/gateway_client.py:43-49` `gateway_ws_target`; `:334-433` `connect_gateway`).
- Frames are plain JSON-RPC 2.0 `{jsonrpc, id, method, params}` (`gateway_client.py:248`). No client hello is needed. The server sends one unsolicited `gateway.ready` event.
- A method allowlist in the script makes any other verb throw before it reaches the socket.
- The script prints field names, types and counts only: no ids, titles or message text.

**Methods called, in order:** `runtime.describe {}`, `session.active_list {}`, `inbox.list {limit: 5}`, `session.list {scope: 'stored', limit: 5}`, `approval.pending {session_id: 'nonexistent_probe'}`, `session.transcript {session_id: <the one stored row>, order: 'latest', limit: 2}`, `session.active_list {}`. Then `close(1000)`.

**Not called:** `session.resume`, `session.events.since`, `inbox.read`, `prompt.submit`, any `*.respond`, or anything else that writes.

**Observed result shapes:**

| Call | Result |
|---|---|
| `attach --json` | Keys `client_code_sha, detail, endpoint, protocol, protocols, reason_code, start_context, state, ticket, url`. `protocol = hermes-gateway-v1`, URL `ws://127.0.0.1:<port>/api/ws`. |
| WebSocket upgrade | Negotiated subprotocol `hermes-gateway-v1` (OK). |
| Unsolicited frame | `event gateway.ready` with payload keys `change_events, heartbeat, replay_epoch, session_authority, skin`. |
| `runtime.describe` | `{authority_epoch: number, capabilities: string[13], instance_id, profile_id, session_create: {parameters: string[28], sources: string[6]}, skin: {...}}`. **`session-transcript-v1` is present** (also `clarify-batch-v1`). |
| `session.active_list` (before) | `{sessions: []}`, count **0**. |
| `inbox.list {limit: 5}` | `{items: [], unread_count: number}`: 0 items, `unread_count` 0. This local profile has no inbox items, so `InboxItem` field shapes were not observable here. |
| `session.list {scope: 'stored', limit: 5}` | `{scope: 'stored', next_cursor: null, sessions: [1 row]}`. Row keys `id, message_count, model, resolved_id, running, session_id, source, started_at, title` (`source` = `local`). Matches `CanonicalSessionListRow` without picker fields. |
| `approval.pending {session_id: 'nonexistent_probe'}` | Error `code 4001`, `message not_found`, `data.reason not_found`, as expected. |
| `session.transcript {order: 'latest', limit: 2}` | `{session_id, rows, next_cursor: string, reset: true}`. 3 rows, keys `role, row_id, row_kind, text, timestamp`; roles assistant, tool, assistant; all `row_kind: message`. |

Two details of `session.transcript` confirmed live:
- `limit: 2` returned 3 rows, because a tool result is kept on the page with its call (the documented "plus tool results of the call at its edge").
- A read without a cursor reports `reset: true`.

**Before and after `active_list` (no-attach evidence):**
- The transcript target was **not** in `session.active_list` before the call, and its row had `running: false`.
- After `session.transcript`, `session.active_list` still had **0** sessions, and the target was **not** present.
- An attach adds a subscriber, and `closed_idle_unviewed` then lists the session (`gateway/session_local_close.py:23`). Its absence afterwards confirms the transcript read did not attach.

**Socket close:** clean, `code 1000`, `wasClean true`. The probe held no subscriptions, so the server's `close()` only releases the connection (`gateway/session_controls.py:1041-1045`). No orphan-close is armed.

**Limitations:**
- This local profile is nearly empty (0 live sessions, 0 inbox items, 1 stored session). The approval-not-found path and the transcript or no-attach path were exercised. Non-empty `inbox.list` and `active_list` row shapes were not.
- The probe used a native CLI ticket, not the Desktop or Webapp connection. Sessions owned by another principal could therefore answer `permission_denied` where the Desktop's operator connection would not. The one session read here was readable.
- Re-running the probe against the Mac mini with a populated profile would cover the missing shapes.
