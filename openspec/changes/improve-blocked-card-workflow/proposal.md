# Proposal: improve-blocked-card-workflow

Status: proposal only. Nothing in this change is implemented, deployed or configured. Origin: "Scope blocked-card workflow improvements" (t_cb6f2cd2).

## Why

Mason has four gaps in how blocked Kanban cards reach him through Mission Control (MC). Phase 0 measured them on the live board (kanban.db, 2026-12-01 to 2026-12-04; full numbers in `design.md` §Baseline).

| # | Gap | Evidence |
|---|---|---|
| G1 | `blocked` does not say who the wait is on. | 14 of 51 blocks (27%) carry no `kind`: librarian 10, ops 3, default 1, dev 0. |
| G2 | The escalation review runs on an LLM cron. | The groomer (cron 3a72ecc063a7, hourly 07-22) is already gated by `blocked_monitor.py`: 17 of 37 ticks were suppressed, 20 woke the LLM, 2 of those answered `[SILENT]`, and several more reported only that cards aged into the next bucket. The gate exists but is too noisy; the premise "no gate" is wrong. |
| G3 | Human-block reasons are unstructured. | 40 of 51 blocks (78%) have no parseable `ASK:`; 7 (14%) are decision-ready. ops: 17 blocks, 3 valid asks, 0 decision-ready. |
| G4 | No follow-up after an ask reaches him; dependency waits are not grouped under what unblocks them. | 10 of 37 needs_input/capability blocks sat over 2 h and 6 over 8 h; 15 of 37 were on cards that hold other cards through `kanban_link` edges. Median time to resolve is 16 minutes, so most asks are fine; the tail is the problem. |

## What changes

Four items, built in the order 1, 3, 2, 4 (grouping before the ladder, because the ladder reads held-card counts). Item 4 is last and smallest. Task sections in `tasks.md` follow the build order: 1 validation, 2 grouping, 3 ladder and delivery, 4 monitor gate.

1. **Block-time validation** (G1, G3). MC registers a `pre_tool_call` hook scoped to `kanban_block`. For kind `needs_input` or `capability` with no parseable `ASK:`, or an absent kind, it vetoes once per card run with a redo message; the second attempt passes with a recorded warning. Fails open. The `ask-block` skill wording changes so that `needs_input` means Mason and agent-to-agent waits use `dependency`; an optional `NEXT:` line is proposed at low priority.
2. **Tiered reminder ladder** (G4). Deterministic, no LLM. Needs-you lane only for the first rungs, one push, then one daily digest grouped by root blocker, stopping on answer or unblock. Delivery goes through `hermes-push`; Phase 0 found two limits (no custom content API, no URL field), so the delivery adapter is specified with the smallest fixes.
3. **Edge-based grouping** (G4). One ask per root blocker showing "holding back N cards", built from `kanban_link` edges, never from ids cited in text. Dependency-kind waits nest under the card that unblocks them.
4. **Exception-only review** (G2). Rescoped from the original ask: instead of a new dispatcher-tick check, tighten the existing monitor gate so age-bucket crossings and cards leaving the column no longer wake the LLM, and let the ladder own "age it up". The tick hook stays as a documented alternative.

Also in scope: a hook-drift guard (we run Hermes v0.23.6; hooks are plugin API, not core, but they are not a stable contract), so that a silent failure of any of the above is visible in MC.

## Prerequisites found in Phase 0 (not assumptions)

- MC is enabled only in the **default** profile's `plugins.enabled`. Kanban workers run under their own profile (dev, ops, librarian), so a `pre_tool_call` hook registered by MC would not fire for them today. Enabling MC in each profile is a live config change and Mason's call (ACTION ITEM at deploy time, not part of this change).
- `hermes-push` can push only on its own four hooks. It has no send API, and the payload has no URL field, so an iOS tap cannot deep-link into MC. See design D6.
- MC currently states "register() registers no tools or hooks" and "read-only, no model calls". This change breaks the first statement deliberately; the second still holds.

## Non-goals

- No change to ASK/OPTIONS/RECOMMEND/WHY, and no adoption of the Kanban Empowered plugin (t_27bdbad3).
- No core Hermes patch and no patch-queue entry. Plugin hooks only.
- No Telegram or other channel. No LLM in the validator or ladder.
- No automatic unblock, answer or archive of any card.
- No UI redesign. Grouping adds fields and one nested row style; the existing Needs-you card is unchanged.

## Risks

- Hook drift (see design D8): mitigated by a contract check, a liveness ledger and an MC banner.
- A veto costs one extra model turn per vetoed card. Bounded to once per card run.
- Push fatigue: bounded by the ladder, a per-day cap and quiet hours (the quiet-hours rule is my addition, easy to drop).
- Missing edges: grouping and the "holds cards" rung only see `kanban_link` edges. Agents that mention a card in text without linking it are undercounted. Phase 0 saw 45 `linked` events in total, so edge use is modest.

## Rollback (summary; per-item detail in `design.md` §Rollback)

Every item has a config kill switch read at call time (no restart), and the hard rollback is removing MC from `plugins.enabled`, which restores today's behavior. No item migrates data or changes Kanban schema.
