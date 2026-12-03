# Build report: add-mission-control-page (branch `mc-build`)

Date: 2026-12-03. Stage 2 build (groups 2 to 6) and Stage 3 multi-review by the first coordinator; finish (dev decisions, the seven round-3/4 fixes, final regression review, verify chain, this report) by the finishing coordinator. Not pushed (dev pushes).

## Status by task group

| Group | Status |
|---|---|
| 1 Spikes | done (before this build) |
| 2 Repository and tooling | done (2.1 to 2.4): `b90411f`, `9ca4a90` |
| 3 Pure core | done (3.1 to 3.8): `5be9804` |
| 4 Backend read paths | done (4.1 to 4.5): `01804b8` |
| 5 Backend write paths | done (5.1b, 5.1 to 5.4): `01804b8` |
| 6 Desktop/web half | done (6.1 to 6.6): `72e0fe0`, `25df79c` |
| 7 Verification | 7.2 done. 7.1, 7.3 (live part), 7.4, 7.5, 7.6 need the live Mac mini or a device: left unchecked for dev |
| 8 Release | not started (tag after merge; archive is Mason's call) |

## Verify chain (at `8c87bcb`, Windows 11, Node, Python 3.14 venv)

| Check | Result |
|---|---|
| `biome ci .` | clean |
| `tsc --noEmit` | clean |
| Node tests (`npm test`) | 203 passed, 0 failed |
| `check:bundle` (committed `desktop/plugin.js` equals a fresh build) | ok, 68,314 bytes, imports only `@hermes/plugin-sdk`, `react`, `react/jsx-runtime` |
| pytest | 188 passed, 4 skipped (POSIX directory permissions ×2, file symlink creation ×2: not available on Windows without a privilege), 1 warning (Starlette `httpx` deprecation in the optional route tests) |
| `hermes plugins validate .` (Hermes Agent v0.23.6, local CLI) | Validation passed, zero failures, zero warnings (one informational isolation note: backend runs in the plugin host) |
| `openspec validate add-mission-control-page --strict` | valid |

CI runs the same chain (`.github/workflows/ci.yml`), plus `hermes plugins validate . --install-deps`. The 4 skipped tests run on macOS/Linux CI.

## Carry-in evidence

- **a. kanban.db read-only open** (macOS refuses `mode=ro` on an idle WAL database). Code: `dashboard/kanban_read.py` (`open_readonly`: `mode=ro` → `query_only` fallback only with checkpoint-on-close control and no WAL frames → `immutable=1` only in a read-only directory with no `-wal` → labeled gap; path resolved once). Tests: `tests/py/test_readonly.py` (live writer with WAL present, idle board with WAL absent, 0444 board and job files, forced `query_only` refusing writes and never checkpointing, Python 3.11 fail-closed matrix, symlinked board, whole-tree snapshot unchanged), `tests/py/test_static.py` (no GET handler reaches a write call). Research: `docs/research/kanban-readonly-probe.md`. Design: "Carry-in a". On macOS with Python 3.11 an idle board in a writable directory is a labeled gap by design (the idle-board proofs accept exactly that gap).
- **b. `session.resume {omit_messages}` is not side-effect free.** Evidence from source and a live probe: `docs/research/gateway-contracts.md` (Part B and "Live probe"), `scripts/gateway-probe.mjs`; design "Carry-in b". Reads use only `session.active_list`, `approval.pending`, `session.transcript`, `inbox.list`, `runtime.describe`. Tests: `tests/ts/data-allowlist.test.ts` ("the data layer and UI never name a forbidden gateway method or the raw bridge", "ten full refreshes read only the allow-listed sources: zero writes, zero model calls during render", "the real plugin entry points … read only the allow-list"). Spec: `mission-control-data-access` "Reads never attach". Known gap in README (a clarify item shows its question only when this window received the event).
- **c. Orca's two non-blocking notes.** "Clarify polling" now sits under "Permitted read sources" in `specs/mission-control-data-access/spec.md`; the totals examples in `specs/in-flight-rollup/spec.md` ("Example line", "Nothing needs Mason") follow the split-totals rule (waiting on you equals the Needs-you card count, no "unclassified" figure). Tests: `tests/ts/totals.test.ts`.

## Multi-review (`.multi-review/mr-20261203-1052/`)

| Round | Lenses | Raw → deduped findings | Outcome |
|---|---|---|---|
| 1 | correctness, security, spec, tests, maintainability | 31 → 25 (22 autofix, 3 discuss) | 22 fixed (`a609b5a` … `45b336f`, `312a6af`); 3 for dev |
| 2 | same five | 32 → 14 | fixed (`e282456` … `ae57862`) |
| 3 | same five | 19 (mostly re-flags of partial round-2 fixes) | 2 fixed by the first coordinator (`ae7f178`, `38b1cc3`); rest became the "seven small items" |
| 3b (narrow re-check) | correctness, tests | 3 | folded into the seven small items |
| Final regression review (finish) | one independent reviewer, scoped to the finish commits | 4 (2 medium, 2 low) | 3 fixed, 1 accepted (below) |

The three round-1 "discuss" items went to dev and are settled by the dev decisions below.

**Final verdict: clean for the scoped commits after the F1, F2 and F4 fixes; one cosmetic item accepted (F3).** As dev's brief specified, only one regression review was run; the F1/F2/F4 fixes were checked by their own tests and the full chain, not by a second review.

## Dev decisions applied (`dev_decisions_mc.txt`, logged in `decision.md`)

1. Card-action race window: accepted known limit, documented (README, design). No core change.
2. Missing `jobs.json` = "no scheduled jobs" (healthy); unreadable/corrupt = "job state unavailable", headline not healthy. Spec scenario fixed plus a new "Unreadable job file" scenario; refinement of DONE MEANS 8 noted in `decision.md`. `aec11a9`, `5c27317`.
3. Same profile + session ID across two connections: accepted known limit, documented. No key change.
4. The seven small items, one commit each with tests:

| # | Item | Commit |
|---|---|---|
| 1 | Overlapping `PUT /state` re-showed a snoozed row | `7bc62d8` (plugin-level state writer) |
| 2 | Session row with a missing or non-string status dropped without a gap | `4a1f7bd` |
| 3 | Recent-done SQL without `LIMIT` | `7663fac` (+ `be61b87`: SQL literal inline for the static write check) |
| 4 | In-flight decision gate released on a cancelled refetch | `1613c6a` (reconciler) |
| 5 | Closed-page badge built from a superseded summary | `0616993` |
| 6 | Python 3.11 symlinked `kanban.db` path check | `a5f7563` |
| 7 | Two idle-WAL tests expecting ok=true on macOS Python 3.11 | `67742f3` |

Final-review follow-ups: `ea7afc8` (F1: reconciliation cancels with `revert: false`, since TanStack's default revert could restore a pre-write summary), `e826935` (F2: a lone failed non-optimistic write no longer overwrites a newer cached state; any failure re-reads), `5c27317` (F4: a file in place of the `cron` directory is "unavailable", not "no scheduled jobs"), `8c87bcb` (bundle rebuild).

Where the bug could be reproduced, the new test was confirmed to fail before its fix (SQL LIMIT, symlink via a portable simulation, idle-WAL proofs via a simulated macOS + Python 3.11 plugin, session status, badge, reconciler page test, cancel revert, cron permission and not-a-directory). The state-writer and reconciler are new modules; their unit tests describe the original failure sequences.

## Decisions taken by the finishing coordinator (no questions asked, per dev's rule)

- **F3 accepted, not fixed** (reconciler can overwrite a slightly newer post-write summary that landed during its own read). Both values are post-write and the next poll corrects it. The obvious fix ("skip publishing if the cache changed during the read") was tried and reverted: a closed-page background summary read that started *before* the write is not cancelled by `cancelQueries` (it calls the loader directly), so landing mid-read it would make the reconciler skip publishing and open the gate on pre-write data.
- **Lone snooze vs an in-flight `GET /state` poll** (noted by the final reviewer as not caused by these commits): a single snooze publishes its server response without cancelling an in-flight poll; a poll that started before the PUT and lands after it re-shows the row until the next poll (≤30 s). Accepted as a known limit; it existed before.
- `dev_decisions_mc.txt` was not on disk when the finish began; work started from the finish brief (which restates the same four answers), and the docs were aligned with the file once it appeared (`c1de089`).
- `cron_read.read_profile` now tells "absent" from "unreachable" with one `stat` rather than `Path.exists()`, which on POSIX reports a permission error as absent (would have shown a healthy "no scheduled jobs"). This goes slightly beyond the letter of decision 2 but implements its intent.

## Concurrency note

Another session committed `e306706` (`test(cli)`: scrub delegated-child and `HERMES_KANBAN_*` variables in the CLI integration fixture) into this worktree during the finish. It does not overlap the finish commits; it was left as is and passes. Log and status were checked before each finish commit.

## Known limits (README "Known limits", plus the two items accepted above, which are recorded here only)

- Default kanban board only; Hermes Desktop and the Webapp only (legacy dashboard not supported).
- Clarify prompts are found by polling; the question text shows only when this window received the event; answered in the thread.
- Report full text needs `session-transcript-v1`; otherwise preview + Open thread.
- Only a job's latest failed run is kept out of Reports.
- One-time schedules count as ≥24 h; a delivery failure counts as a streak of one.
- Polling ≥15 s; events accelerate when a socket exists.
- Missing `jobs.json` = "no scheduled jobs"; unreadable = "job state unavailable" (not healthy).
- Card-action check-then-write window (milliseconds, user-initiated after the 10 s undo); a core `--expect-event` verb is a hermes-agent follow-up.
- Same profile name + session ID on two connections collapse into one row.
- On macOS with Python 3.11 (no checkpoint-on-close control), an idle board in a writable directory is a labeled board gap instead of a read.
- The two accepted items above (F3, lone snooze vs in-flight poll).

## Left for dev

7.1 live comparison, 7.3 live part (provider-request count and read-only proof on the Mac mini; the automated parts pass here), 7.4 end-to-end actions, 7.5 degradation drills (read 7.5's "missing `jobs.json`" with the DONE MEANS 8 refinement), 7.6 clean-profile install (phone, Desktop against a remote backend), then push, tag and archive.
