# Decision record: add-mission-control-page (Stage 1 joint review)

Date: 2026-12-03. Participants: dev (coordinator) and the Orca review agent (worktree `mc-review`).

## Reviewed baseline

| Revision | What it was | Orca verdict |
|---|---|---|
| 3b90ce4 | First proposal | not reviewed (superseded) |
| b71cc5f | Mason's decisions 1 to 6, conventions | not reviewed (spike table pending) |
| bfce721 | Spike results S1 to S5 recorded | **revise**, 5 blocking findings, 14 non-blocking |
| 5945f45 | Revised for the 5 blocking findings | **revise**, 2 of 5 still open (clarify polling not in the spec, `decision.md` missing), 3 small alignment items |
| (this commit) | Clarify polling in spec, cron interval and minify wording aligned, this file | see "Final verdicts" |

Dev's own verdict on bfce721 agreed with `revise`: the review findings were checked against the files and are real (a reply write with no allow-list entry, a spec that excluded review cards right after including them, bot obligations in a parser spec, and a read contract that did not cover clarify discovery).

## Evidence and test plan

- `openspec validate add-mission-control-page --strict` passes on this revision.
- Spikes (design.md "Spike results"): S1 PASS in the Webapp at desktop width and iPhone width, with `ctx.rest` reaching the Python half; Hermes Desktop on a remote backend needs Install from Git, with the Desktop switch enabled once per browser/device. S2 PASS. S3 PASS for approvals, PARTIAL for clarify (no list method; polled via `session.resume` snapshots). S4 PARTIAL (path confirmed, real turn not sent). S5 PASS.
- Build-level verification lives in tasks group 7, including a live comparison against `kanban.db`, `jobs.json`, `inbox.list`, a zero-model-call proof, a read-only proof, end-to-end actions (including a real approval and a reply on a throwaway cron job), degradation drills, and a clean-profile install covering a fresh phone browser and Hermes Desktop against a remote backend.

## Key assumptions and tradeoffs

- Hermes plugin conventions win over `dev/default-stack`: unified package, TypeScript with esbuild (as meshy), committed minified `desktop/plugin.js`, zero `hermes plugins validate` warnings.
- Writes go through the public `hermes kanban` CLI, not core imports (a private core import is a validation warning).
- Open assumption R4: Desktop-against-remote parity is not yet proven; task 7.6 tests it.
- Open assumption R6: a one-time schedule counts as 24 hours or longer, and a delivery failure counts as a streak of one (so repeated delivery failures on a frequent job stay a quiet note; known gap, accepted).
- Clarify prompts raised while no viewer was attached are found on the next poll, not instantly.
- A reply on a card with no buttons is a comment only; the card stays blocked until Mason decides.
- 2026-12-03 (superseded by `revise-mission-control-ui`): the line above now describes **Send note**, which still adds a comment only. The new **Send & resume** adds the comment and then unblocks the card, and **Resume without reply** unblocks it with no comment. All three are held for 10 seconds with Undo.

## Spike plugin: config changes and reverts

| Change | Revert | Verified |
|---|---|---|
| Installed throwaway plugin `mc-spike` in `~/.hermes/plugins/mc-spike` | `hermes -p default plugins remove mc-spike` | directory gone; `hermes plugins list` has no mc-spike |
| One line `mc-spike` added to `plugins.enabled` in `~/.hermes/config.yaml` | `hermes -p default plugins disable mc-spike` | `config.yaml` sha256 equals the recorded original (`6d35161b...e137a`), no diff |
| Desktop copy created at `~/.hermes/desktop-plugins/mc-spike` (by the gateway) | deleted its two files and the directory | `desktop-plugins` now holds only `plan-usage` |

No service was restarted. Spike report files are in the dev profile scratch directory only.

## Final verdicts

- Dev: **proceed** on 4e53ee5.
- Orca: **proceed** on 4e53ee5 (strict validation passes; items 2, 5, 10 and 19 confirmed fixed). Two non-blocking notes carried into the build: move the "Clarify polling" scenario under "Permitted read sources" (no behavior change), and correct the totals example in `in-flight-rollup` (spec lines 27 and 31) during task 3.5 and the first test pass.

## Disposition

**proceed.** Both verdicts agree on 4e53ee5, no approval or external prerequisite is outstanding, and build (`openspec apply`) was not started by this task.

## Remaining calls for Mason

None blocking. Two things to know: Hermes Desktop on a remote backend needs a separate Install from Git step (documented in the README task), and rolling out the ask block to the bots is owned by default and is not part of this build.

## Build-time decisions (Stage 2, 2026-12-03, after multi-review round 3)

Made jointly by dev (`dev_decisions_mc.txt`); recorded by the finishing coordinator.

1. **Check-then-write race on card actions: accepted known limit.** The event re-check stays; core is not touched. The window between the check and the `hermes kanban` write is milliseconds and every write is user-initiated after the 10 s undo hold. A core `--expect-event` verb (compare-and-set) is a follow-up for hermes-agent. Documented in README "Known limits" and design "Known limits accepted by dev". No code change.
2. **Missing vs unreadable `jobs.json`.** A missing file is "no scheduled jobs" and healthy; a file that exists but is unreadable or corrupt is "job state unavailable" and the headline does not claim healthy. Approved design D4 / task 4.2 wins over the original spec scenario "Missing job file" (which said "unavailable"); the `dev` profile legitimately has no `jobs.json`. The scenario is corrected and a new scenario "Unreadable job file" carries the gap rule. **Refinement of DONE MEANS 8** (proposal.md, "Degrades safely"): a missing `jobs.json` is labeled "no scheduled jobs" (not a gap); a corrupt or unreadable one is a labeled gap ("job state unavailable"). Drill 7.5 is read with this meaning. Code: `dashboard/cron_read.py` now distinguishes absent from unreachable with one `stat` (POSIX `Path.exists()` reported a permission error as absent, which would have shown a healthy "no scheduled jobs"). Tests: `tests/py/test_cron.py` (missing, invalid, directory-in-place, permission denied simulated and real POSIX chmod), `tests/ts/headline.test.ts` (headline healthy for `no_jobs`, never healthy for `unreadable`; cron lines).
3. **Same profile and session ID on two gateway connections: accepted known limit** (one backend, four distinct profiles today). No key-format change, no migration. Documented in README and design.
4. **The seven small round-3/round-4 items are fixed**, one commit each with tests; see `build-report.md`.
