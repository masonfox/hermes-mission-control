# Tasks: improve-blocked-card-workflow

Order: 0 gate, 1 validation, 2 grouping, 3 ladder and delivery, 4 monitor gate, 5 health, 6 rollout. Each task ends with a verification. Commit after each task. Nothing here deploys or edits live Hermes config; rollout steps that do are marked ACTION ITEM for Mason.

## 0. Review gate

- [ ] 0.1 Mason reviews this change. `decision.md` records his answers to the three open questions in `design.md`. Verify the file lists each as answered before any code task starts.

## 1. Block-time validation (G1, G3)

- [ ] 1.1 Spike: in a scratch profile, register a no-op `pre_tool_call` hook from a throwaway copy of the plugin and run a kanban worker that calls `kanban_block`. Record whether the hook fires, the kwargs it receives, whether `HERMES_KANBAN_TASK` is set, and whether a `{"action": "block"}` return reaches the model as the tool result. Verify with the recorded transcript in `build-report.md`. Also record which profiles load MC (today: default only).
- [ ] 1.2 Add `scripts/check-hook-contract.py` (spec hook-health) and run it against v0.23.6. Set `requires_hermes` to the first version that has the needed hooks and list them in `provides_hooks`. Verify exit 0 on v0.23.6 and non-zero on a fixture with a renamed hook.
- [ ] 1.3 Port the ask parser to Python (`dashboard/ask_block.py`) and add one shared fixture file used by the TypeScript tests, `ask_block_audit.py` and the port, including `NEXT:`. Verify all three agree on every fixture.
- [ ] 1.4 Implement the hook, the `(task_id, run_id)` ledger, the redo message, fail-open and the 250 ms budget (spec block-validation). Add `config.json` reading with the `block_validation.enabled` switch. Verify with unit tests for each scenario in the spec, including corrupt ledger, missing run id, timeout, `dependency` with and without an open parent, and that a veto writes no `blocked` event.
- [ ] 1.5 Integration test with a scripted worker: deficient call, veto, retry, pass; valid call; kind missing. Verify the card ends blocked with the ledger sequence `vetoed, passed_unvalidated`, and that `block_recurrences` is 1.
- [ ] 1.6 Add the unstructured-ask chip for `passed_unvalidated` and the optional NEXT line display (flagged, default off). Verify with a harness render and unchanged desktop pixel diff.
- [ ] 1.7 Draft the `ask-block` skill patch (design D2) as a branch in the skill's repo or a patch file for the dev bot. Do not apply to the live skill. Verify the patch text matches D2 and review it with Mason in the PR.

## 2. Edge-based grouping (G4)

- [ ] 2.1 Add the recursive descendant query to `dashboard/kanban_read.py` (UNION, cycle-safe, inside `_read_snapshot`). Add `held`, `nested_waits`, `root_id`, `nested_under` to each card in `/summary`, behind `grouping.enabled`. Update `docs/contract.md` with a version bump. Verify with unit tests: two open descendants, a done descendant, a cycle, a text-only citation, a missing parent row.
- [ ] 2.2 Render the root group: "holding back N cards", nested asks and nested dependency waits, flat fallback when fields are absent. Verify with harness fixtures and with the desktop pixel diff unchanged when `held.count` is 0 for every card.
- [ ] 2.3 Performance check on a copy of the live kanban.db: the board read stays within the current budget. Verify and record the timings.

## 3. Reminder ladder and delivery (G4)

- [ ] 3.1 Spike: confirm `on_kanban_dispatch_tick` fires in a process that has MC loaded (gateway or a dispatcher process), and at what interval. If not, implement the daemon-timer fallback with a file lock. Record in `build-report.md`.
- [ ] 3.2 Spike, with Mason's consent: send one real test push with a harmless title through `/api/plugins/hermes-push/test`, then one with a custom type and a custom `session_id`, to learn whether the gateway accepts unknown types and what the app does on tap. Verify by Mason's report from the phone. If he declines, ship option A only with type `clarify` and mark the rest UNVERIFIED.
- [ ] 3.3 Add the `POST /send` route to a fork of `hermes-push` (design D6 option B), reusing `GatewaySender`, with a test. Verify the existing plugin tests still pass and the route sends nothing without a registered device. Propose it upstream. Do not install the fork live; that is Mason's ACTION ITEM at rollout.
- [ ] 3.4 Implement the pure `evaluate()` with all rungs, stop conditions, limits and quiet hours (spec reminder-ladder), no I/O. Verify with table-driven tests that cover every scenario and a property test that evaluating twice gives the same actions.
- [ ] 3.5 Implement the runner, ledger (atomic, locked, write-before-send, 3 retries, 30-day prune), `PushAdapter` and `config.json` switch. Verify with a fake adapter: no duplicate rungs across restarts, `send_failed` after 3 failures, nothing sent when disabled.
- [ ] 3.6 Dry-run mode (`reminders.mode: dry-run`) that writes would-be pushes to the ledger and sends nothing. Run it for a week on the live board before the first real push. Verify the ledger shows the expected rungs for real asks.

## 4. Exception-only review (G2)

- [ ] 4.1 Update `blocked_monitor.py` per spec blocked-column-review (no age buckets, no departure-only changes) and its tests in `~/.hermes/scripts/tests`. Update the groomer cron prompt text. Both are files outside this repo, so ship them as a patch in the PR and as a card for the default profile; do not edit live. Verify with the fixtures: bucket crossing and departure give identical output; new reason, loop and silent-wait change it.
- [ ] 4.2 After two weeks, report wakes, suppressed ticks and silent replies against the baseline (spec requirement "Measured outcome").

## 5. Hook health (all items)

- [ ] 5.1 Startup self-check writing `health.json`, the liveness cross-check against `task_events`, tick heartbeat, and `health` in `/summary` (spec hook-health). Verify with tests that simulate a missing hook, a block event without a ledger row, and a stopped tick.
- [ ] 5.2 Render the single health line under the In flight header only when something is not ok. Verify with harness fixtures for ok and degraded.

## 6. Rollout and tuning

- [ ] 6.1 Write the rollout runbook in `docs/` with the soft and hard rollback steps from design D9, the kill-switch file locations, and an explicit ACTION ITEM block for Mason: enable MC in the dev, ops and librarian profiles, install the hermes-push fork, restart the gateway. Verify the runbook commands against a scratch profile.
- [ ] 6.2 After two weeks of ledger data, re-tune the thresholds (30 min grace, 8 h, digest hour, caps) and record the change in `decision.md`.
- [ ] 6.3 Run `npm run check`, the Python tests and `scripts/check-hook-contract.py` in CI. Verify green on the PR.
