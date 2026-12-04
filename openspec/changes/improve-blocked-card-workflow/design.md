# Design: improve-blocked-card-workflow

## Baseline (Phase 0, measured 2026-12-04, read-only)

Sources: `ask_block_audit.py --days 7`; kanban.db `task_events` and `task_links`; `~/.hermes/cron/output/3a72ecc063a7`; the `hermes-push` plugin source (v0.2.0) and `~/.hermes/hermes-push/tokens.json` (structure only, no secrets read out).

**Ask quality (7 days, 51 blocks of kind needs_input/capability/none).**

| bot | blocks | valid ASK | decision-ready (has usable RECOMMEND) |
|---|---|---|---|
| default | 7 | 1 | 1 |
| dev | 8 | 6 | 5 |
| librarian | 19 | 1 | 1 |
| ops | 17 | 3 | 0 |
| total | 51 | 11 (21.6%) | 7 (13.7%) |

Question-only (valid ASK, no usable RECOMMEND) = 4. Free text = 40 (78.4%). Review requests: 14, of which 2 start with `RECOMMEND:`. The convention landed on 12-03, so part of the window predates it; dev (the author of the convention) is the only bot near compliance.

**Stuck time (all 51 `blocked` events, 12-01 to 12-04).**

| measure | value |
|---|---|
| resolved / still open | 48 / 3 (t_cd18e5d7, t_3c0d4368, t_d8aab66d) |
| ended by | unblocked 35, archived 9, completed 4 |
| time to resolve | median 16 min, mean 4.4 h, p80 4.5 h, p90 27 h |
| by kind (median) | needs_input 14 min, capability 59 min, no kind 11 min |
| needs_input/capability (n=37), age (open ones counted to now) | over 2 h: 10 (27%); over 8 h: 6 (16%); over 24 h: 1 |
| all 51 | over 2 h: 16; over 8 h: 10; over 24 h: 5 (four of these are one 27 h batch, probably a bulk archive) |
| kind missing | 14 of 51 (27%) |
| on a card with `kanban_link` descendants | 17 of 51; of the 37 needs_input/capability blocks, 15; max 2 descendants; 5 have an open descendant now |
| the 10 human blocks over 2 h | 4 held descendants (5.1 h, 27 h, 3.1 h, 16 h) |
| dependency waits | 9 `dependency_wait` events; these go to `todo`, never to `blocked` |
| loop detector | 24 `block_loop_detected` events (11 on one card, t_13980e91) |

Caveats: descendants are counted from current links, not links at block time. The window is four days. "Held" uses transitive descendants.

What the numbers say for the ladder: most asks resolve inside 20 minutes, so a push inside the first hour is almost always noise. The tail (over 8 h) is 16% of human blocks, which is roughly one push per six asks. The "holds other cards" shortcut would apply to 40% of human blocks (15 of 37) if it fired at once, so it needs a grace period (D3).

**Groomer gate (gap 2).** `blocked_monitor.py` already hashes a deterministic snapshot and the cron wakes the LLM only when it changes. Over 37 ticks since 12-02: 17 suppressed, 20 woke the LLM. Of the 20, 2 replied `[SILENT]`, and the 12-03 12:00 run reported only that six cards moved from the 6-24 h bucket to 1-3 d. Causes of avoidable wakes: age-bucket boundaries are in the hashed output, and cards leaving the column change the hash.

**hermes-push (what it actually does).**

- Delivers to the Hermes Mobile iOS app through APNs, via a stateless third-party gateway (a Cloudflare Worker at `hermes-push-gateway.tulusheg.workers.dev`). One device is registered (`apns_env: production`, app 1.0). The token store holds a gateway-issued capability, not a secret MC would mint.
- Payload fields: `type`, `session_id`, `title`, `body`, optional `thread_id` (APNs thread grouping). `session_id` is what the app opens on tap, so the only deep link is "open this chat session". There is no URL field. A deep link into MC is not possible today.
- Triggers are four hooks on its own pipeline (`pre_approval_request`, `post_llm_call`, `on_session_end`, and `pre_tool_call` filtered to `clarify`). Kanban workers are headless and never call `clarify`, so no kanban block ever pushes. That is exactly G4.
- No public send function. The `/api/plugins/hermes-push/test` route sends a fixed generic payload with a synthetic session id and cannot carry our text. `GatewaySender` is reachable only through the plugin's module globals.
- Not verified: whether the gateway accepts types other than the four above, and whether the app routes an unknown `session_id` gracefully. Verifying needs one real test push to Mason's phone; it is task 3.2, run with his consent, not done in Phase 0.

## Decisions

### D1. Where the validator lives and what it needs (item 1)

`register(ctx)` in the MC package calls `ctx.register_hook("pre_tool_call", _validate_block)`. The hook:

1. Returns `None` at once unless `tool_name == "kanban_block"`.
2. Reads `args.kind` and `args.reason`. If `kind == "dependency"` and the card has no open parent (read-only query of `task_links`), treats it as `needs_input`, because core re-kinds it the same way (`block_task`, `rekind_reason: no_open_parent`) and would otherwise let a free-text reason through.
3. Applies the rule: kind in {needs_input, capability} and reason does not parse to a valid ask → veto; kind absent → veto; any other kind (`dependency` with an open parent, `transient`) → pass.
4. Veto state is a row in `plugin-data/hermes-mission-control/validation.json`, keyed by `(task_id, run_id)`. The task id comes from `HERMES_KANBAN_TASK`, falling back to `args.task_id`; the run id is `tasks.current_run_id` read from kanban.db. If either is unavailable the hook passes (fail open). Keying on the run means a new run of the same card gets its own single veto, and a vetoed call never reaches `block_task`, so it does not count toward `BLOCK_RECURRENCE_LIMIT`.
5. First deficient call: return `{"action": "block", "message": ...}` and write `vetoed`. Second deficient call in the same run: return `None`, write `passed_unvalidated`. A valid call writes `passed_valid`.
6. Wraps everything in `try/except` and a 250 ms budget (one local file read, one read-only SQLite query, no network). Any error, timeout or missing input returns `None` and writes `failed_open` with the exception class.

Veto message (exact text is a requirement of the spec): says the reason must start with `ASK:` then `OPTIONS:`, `RECOMMEND:`, `WHY:`; that `kind` must be set; that `needs_input` means Mason and a wait on another agent or card is `dependency` with a `kanban_link` from the unblocking card; that this is the only reminder, and that the next call goes through as is.

The parser is a Python port of the contract in `ask-block-convention`. Three implementations now exist (TypeScript in MC, `ask_block_audit.py`, this port), so tasks add one shared fixture file that all three test against.

Prerequisite and the first spike: the hook fires only in processes that load MC. Today MC is enabled in the default profile only. dev, ops and librarian workers would need `hermes-mission-control` in their profile `plugins.enabled`. Spike 1.1 proves the hook fires inside a kanban worker and that `HERMES_KANBAN_TASK` is present.

Second-attempt warning: the pass-through cannot attach text to the tool result from `pre_tool_call`. The warning is the `passed_unvalidated` ledger row; MC shows an "unstructured ask" chip on that card (it already renders free-text reasons). If `transform_tool_result` proves usable in v0.23.6 it may add a visible note; that is optional.

Out of scope for the validator: valid ASK without RECOMMEND (question-only) is allowed, because forcing a recommendation produces invented ones. The audit keeps reporting it.

### D2. Skill wording (item 1, gaps 1 and 3)

The `ask-block` skill is outside this repo; the wording below is delivered as a skill patch by the dev bot at apply time and reviewed in that card.

- `needs_input` means **Mason**: a decision, answer or approval only he can give. Never use it for a wait on another agent, card, PR check or timer.
- A wait on an agent or card uses `kind=dependency` and a `kanban_link` from the unblocking card to this one. A flaky failure uses `transient`. A hard wall (access, credentials, an action no agent can do) uses `capability` and still needs an `ASK:` line.
- Always set `kind`. A block without one is rejected once by the validator.
- Optional `NEXT:` line (low priority, behind a flag): one sentence on what happens after the answer. Parsed and shown on the Needs-you card when present, ignored when absent; not required for validity and never vetoed. Justification: it lets Mason see the cost of each option. Risk: one more line to leave empty; hence optional and last in the order.

### D3. Reminder ladder (item 2, gap 4)

Pure function `evaluate(now, asks, ledger, config) -> [Action]` with no I/O; a thin runner feeds it and sends the actions. Deterministic, no LLM.

Asks are person-blocked cards (status `blocked`, kind needs_input/capability) plus `review` cards, using the existing MC inclusion rule. Age is `now - block event time`. State is keyed by the block event id, so a re-block is a fresh ask.

| rung | when | action |
|---|---|---|
| 0 | age under 8 h | Needs-you lane only. No push. |
| 0b | age at least 30 min and the card holds at least one open descendant (D4) | push once ("holding back N cards") |
| 1 | age at least 8 h | push once, if rung 0b has not already pushed |
| 2 | every local day at 09:00, while any ask is still open and has had its rung 0b or 1 push | one digest push, grouped by root blocker (D4), listing at most 5 roots plus "and N more" |
| stop | the card leaves `blocked`/`review`, is answered through MC, or is snoozed | cancel; a snoozed ask resumes after the snooze end |

Thresholds (30 min, 8 h, 09:00, five roots) are initial guesses from Phase 0: median 16 min and 16% over 8 h argue against any push before 30 min, and the 40% "holds cards" rate argues for the grace. They live in a config file with these defaults and are re-tuned after two weeks of ledger data (task 6.2).

Additions of mine, not in the ask: a 30-minute grace on the held-cards shortcut (without it 40% of asks would push immediately); quiet hours 22:00-07:00 that defer a due push to 07:00 (flag, default on, easy to drop); a cap of 3 pushes per local day outside the digest.

Ledger: `plugin-data/hermes-mission-control/reminders.json`, written with the same lock and atomic-replace pattern as `state_store.py`. The runner writes the intent before sending; a failed send is retried on later runs up to 3 times, then recorded `send_failed` and surfaced in the MC health line. At-most-once per rung per ask.

Where the clock comes from: the runner is driven by `on_kanban_dispatch_tick` (fires once per dispatch tick, after the dispatch lock is released). Spike 3.1 confirms it fires in a process that has MC loaded. Fallback if it does not: a daemon timer thread started in `register()` in the gateway process, with a file lock so only one process evaluates. The hook is tick-driven, not event-driven; at the dispatcher interval that is adequate for thresholds measured in minutes.

### D4. Edge-based grouping (item 3, gap 4)

Uses `task_links(parent_id, child_id)` only. A recursive CTE (UNION, so cycle-safe) over children gives, for each ask card:

- `held`: transitive descendants whose status is not `done` or `archived`. Count is exact; the id list is capped at 10.
- `nested_waits`: the `todo`-with-open-parent descendants (dependency waits) shown under the ask, in the order of distance.
- Root blocker: an ask with no person-blocked or review ancestor in the open set. An ask that does have one is `nested_under: <root id>` and rendered inside the root's group, so one ask per root with the rest collapsed beneath it.

`GET /summary` cards gain `held {count, ids}`, `nested_waits`, `root_id`, `nested_under`. Additive only; the client ignores unknown fields and falls back to today's flat list when they are missing. `docs/contract.md` gets a version bump. The query reads the same snapshot as `_read_board`, so one consistent read.

Text citations are never parsed. The consequence is stated up front: grouping and rung 0b are only as complete as the edges agents create. The skill change (D2) asks for the edge; an audit counter of blocks citing `t_` ids without an edge is a later metric, not in this change.

### D5. Exception-only review (item 4, gap 2)

Rescoped by Phase 0. The gate already exists. Change:

1. `blocked_monitor.py` stops hashing age-bucket text and stops hashing cards that merely left the column. It keeps: new card, changed reason, new comment after block, loop signal, silent-wait lines. Result: an unchanged board stays silent across bucket crossings.
2. The ladder (D3) now owns "this ask is old", so the groomer prompt drops its "age it up" duty.
3. Optional later: move the monitor logic into an MC function called from the tick hook, so that one detector serves both the ladder and the groomer. Not needed for the gain above, so not specified further.

This item changes a default-profile script and cron prompt, not MC code. It stays in this change because it is the same gap and the ladder makes it possible. If Mason prefers it as a separate change, items 1-3 are unaffected.

The original wording asked for a new dispatcher-tick check with the LLM cron running only on an anomaly. That is what the monitor gate already does on a timer. The tick hook adds latency benefits only, and costs another plugin hook; hence the rescoping. Decision requested: confirm the rescope or ask for the tick-hook version.

### D6. Delivery through hermes-push (item 2)

Limits found in Phase 0: no send API, no URL field, no way for the iOS app to open MC. Options, smallest first:

- **A. Session tap target now, no upstream change.** The ladder sends through a small `PushAdapter`. The push's `session_id` is the ask card's own run session (MC already resolves it as `session_id` on each Needs-you card), so a tap opens the chat that wrote the ask. Title carries "Needs you", body carries the card title and age. `thread_id` is the root blocker id so the phone groups pushes by root. MC itself is reached from there or from the phone's browser; this is not a link into MC and the spec says so.
- **B. A send route in `hermes-push`.** `POST /api/plugins/hermes-push/send {type, title, body, session_id, thread_id}` that calls the existing `GatewaySender` with the suppression policy bypassed, like `/test`. About 30 lines in a plugin we have cloned (upstream is goncharik/hermes-mobile-push-plugin; carry it as a fork or send it upstream). This is the smallest fix for "callable from a script".
- **C. A URL field.** Needs the gateway Worker and the iOS app to carry and open `url`. Neither is ours to change today; ask the maintainer. Until then no deep link into MC.

Recommendation: ship B plus A. If B is refused, the adapter falls back to reading `tokens.json` and POSTing to the gateway itself (D6 fallback), which couples MC to the plugin's private file format and is not recommended. The adapter fails soft: a failed or unconfigured push is logged and shown on the MC health line, and the Needs-you lane is unaffected.

Open question for Mason: who controls the iOS app and gateway? If it is his own, C is cheap and a true MC deep link becomes possible.

### D7. Config and state

All new files live under `plugin-data/hermes-mission-control/`: `config.json` (kill switches and thresholds, read at each call), `validation.json`, `reminders.json`, `health.json`. `state.json` (snoozes, archived reports) is untouched. Every file is bounded (size cap, prune after 30 days) and every read tolerates a missing or corrupt file by using defaults.

### D8. Hook drift (we run Hermes v0.23.6)

What we depend on, and where it could break:

| dependency | v0.23.6 evidence | break looks like |
|---|---|---|
| hook names `pre_tool_call`, `on_kanban_dispatch_tick`, `kanban_task_blocked` in `VALID_HOOKS` | `hermes_cli/plugins.py` | name removed or renamed: hook silently never fires |
| veto shape `{"action": "block", "message"}` | `_get_pre_tool_call_directive_details` | shape changes: veto ignored, everything passes |
| `kanban_block` args `reason`, `kind` | `_handle_block` | argument renamed: parser sees nothing, fails open |
| `blocked` event payload `kind`, `reason` | `_route_block` | ledger cross-check disagrees with DB |
| `task_links`, `tasks.block_kind` | `kanban_db.py` | MC read layer already degrades; grouping falls back to flat |

Detection, in layers, all deterministic:

1. **Contract check** `scripts/check-hook-contract.py`: reads the installed `hermes-agent` (path from `paths.py`) and asserts the table above. Run in MC CI against pinned tags and by hand after every `hermes update`. Exits non-zero with the failing row.
2. **Startup self-check** in `register()`: imports `VALID_HOOKS` if available and writes `health.json` `{hermes_version, hooks_ok, checked_at}`. Missing hook names are recorded, never raised.
3. **Liveness cross-check**: every new `blocked` event with kind needs_input/capability should have a ledger row (`vetoed`, `passed_*`, `failed_open`) written within 60 s. An event without one means the hook did not fire (drift, MC not enabled for that profile, or a crash). The ladder tick has the same heartbeat (`last_tick_at`).
4. **MC banner**: `/summary` adds `health {validation, ladder, push}` each `ok|degraded|off` with a reason; the In flight header shows a single line when any is not ok ("Block validation is not running: no hook activity for card t_xxx"). This is the answer to "fail open hides failures".

`plugin.yaml` keeps `requires_hermes: ">=0.22.0"`; this change raises it to the first version that has the three hooks (checked in task 1.2) and `provides_hooks` lists them.

### D9. Rollback

| item | soft rollback (no restart, seconds) | hard rollback |
|---|---|---|
| 1 validation | `config.json` `block_validation.enabled=false`: hook returns `None` at once | remove MC from the profiles' `plugins.enabled` and restart the gateway (Mason ACTION ITEM); delete `validation.json`; revert the skill patch with git |
| 2 ladder | `reminders.enabled=false`: runner returns before evaluating | as above; delete `reminders.json`. Pushes already sent cannot be recalled |
| 3 grouping | the client falls back to the flat list when fields are absent; server flag `grouping.enabled=false` omits them | revert the PR; contract change is additive, so no data to undo |
| 4 review gate | restore the previous `blocked_monitor.py` and cron prompt from git; the cron schedule is unchanged | same |

None of the items touches kanban.db schema, writes to the tasks table, or edits core.

## Assumptions

1. `pre_tool_call` fires for `kanban_block` calls made by a worker agent, with `args` populated. Confirmed in the dispatch code path; to be proven live by spike 1.1.
2. The kanban worker process has `HERMES_KANBAN_TASK` set (the task protocol says so). If not, the hook fails open and the liveness check says so.
3. `tasks.current_run_id` is the right run key for "once per card". A card that is unblocked and re-run gets one new veto.
4. Mason wants quiet hours; flagged as an addition.
5. Pushing a card-holder at 30 minutes is acceptable; tune in task 6.2.

## Open questions for Mason (none block the spec review)

1. Confirm item 4 as rescoped (tighten the existing monitor) rather than a new tick-hook check.
2. Who controls the iOS app and push gateway (decides whether a true MC deep link, option C, is on the table)?
3. OK to enable MC in the dev, ops and librarian profiles at deploy time (live config change)?
