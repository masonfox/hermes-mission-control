> **Superseded in part by `remove-undo-hold`:** the 10-second hold, Undo and flush-on-leave described here were removed; every card write is sent on click. The text below is the record as built at the time.

# Build report: revise-mission-control-ui

Branch `mc-ui-rev` (worktree `mc-ui-rev`), built on 2026-12-03 on top of the proposal commit cb871e4. Nothing was pushed, merged or archived.

## DONE table (the four requirement groups)

| # | Group (Mason's comment 189) | Status | Evidence |
|---|---|---|---|
| 1 | **Resume from the page.** Send & resume (comment, then unblock; ready, or todo with an open parent), Send note (comment only), ⋯ → Resume without reply. All are held 10 s with Undo and a held message that names the resulting status. One new route `POST /cards/{id}/resume`; no new CLI verb. | **Done**, except the live check (8.3, dev) | See "Group 1 evidence" below the table. |
| 2 | **Readable reply box.** Boundary ≥ 3:1 and placeholder ≥ 4.5:1, at rest and on focus, in dark, light and a custom skin, using theme variables only. Send buttons are always visible and disabled until text is typed. | **Done in the harness.** Live Webapp devtools check open (8.3) | `scripts/visual/contrast.mjs`; numbers below; `src/ui/page-style.tsx`; `before-reply-dark.png`; the send-buttons test in page-actions |
| 3 | **Back to the round-2 design.** Dense collapsed rows, a single expanded two-column item, a tamed body (2-line clamp with More; copyable path and code chips), section headers with icons, aligned In flight and Reports, lowercase bot names, side-by-side screenshots for frames 1, 3 and 5. | **Done.** Phone and Desktop check by the dev is open | See "Group 3 evidence" below the table. |
| 4 | **Lettered ask blocks.** `OPTIONS: (A) … (B) …`, `RECOMMEND: A. <rationale>`, parsed deterministically and never guessed. The live t_4853ea09 parses to a/b/c with a recommended. | **Done** | `src/core/ask-block.ts` (`parseLettered`); `tests/ts/ask-block.test.ts` covers the live fixture and every spec scenario; the rule is in README and `docs/contract.md`; the `DECISION: a (<label>)` record carries the full option text (condition a) |

**Group 1 evidence**
- Backend: `dashboard/actions.py resume()` and the route in `plugin_api.py`.
- Python tests: `tests/py/test_actions.py` (with text, without text, stale 409, comment fails, unblock fails, retry with no second comment, invalid bodies, concurrent resumes, the pre-unblock re-check). `test_cli_integration.py` runs against the real CLI and shows ready, and todo with an open parent.
- Front-end tests: `tests/ts/page-actions.test.ts` (hold for 10 s then exactly one POST, Undo restores the draft, flush on page leave, 409, comment and unblock 502s, Retry resume held with Undo, the correction message).
- Allow-list: `tests/ts/data-allowlist.test.ts` enumerates every write.

**Group 3 evidence**
- Screenshots: `docs/visual-checks/frame-{1,3,5}-side-by-side.png` and `live-fallback-{dark,light,skin}.png`.
- Page tests: `tests/ts/needs-you-page.test.ts` (single expansion, the collapsed main action, Reply focusing the box, ⋯ only on blocked cards, no leading chevron, stale amber, both layouts, the lettered options list, chips copying the exact live path, section headers and totals).
- Remaining frame differences and the SDK-gap table: `docs/visual-checks/README.md`.

## Tasks

- **Ticked:** 1.1 to 7.4, 8.1, 8.2 and 8.4.
- **Open:** 8.3, the live check on the Mac mini (throwaway card, Webapp devtools contrast). It needs a dashboard login and a device, so it belongs to the dev.

## Verification evidence (final, at the commit that adds this report)

| Check | Result |
|---|---|
| `npm run check` (Biome ci, tsc, node tests, bundle check) | pass: **287/287** node tests. `check-bundle: ok (88834 bytes, fresh build identical, imports: @hermes/plugin-sdk, react, react/jsx-runtime)` |
| pytest (`uv run --python 3.14 … python -m pytest`, with `HERMES_KANBAN_*` and `HERMES_DELEGATED_CHILD_CONTEXT` unset) | **232 passed, 4 skipped**. The 4 skips are pre-existing POSIX-permission and symlink tests on Windows |
| `hermes plugins validate . --install-deps` (local Hermes v0.23.6) | **Validation passed**: every check ✓, no warnings |
| `openspec validate revise-mission-control-ui --strict` | **valid**. Three informational notes say archive needs `add-mission-control-page` archived first (expected; see tasks "Workflow follow-up") |
| `npm run visual` (offline, no Hermes login) | **ok**. Frames re-captured; the contrast gate passes |
| `desktop/plugin.js` | rebuilt and committed; equal to a fresh build |

### Reply-field contrast (contrast.mjs, harness with Hermes v0.23.6 input chrome)

| Theme | State | Boundary | Placeholder | Focus |
|---|---|---|---|---|
| dark (nous) | rest | 4.41:1 | 7.94:1 | |
| | focus | 6.31:1 | 7.94:1 | border step 1.43:1, outline 6.31:1 |
| light (nous) | rest | 3.86:1 | 8.73:1 | |
| | focus | 4.12:1 | 8.73:1 | outline 4.12:1 |
| skin (solarized light) | rest | 3.69:1 | 7.67:1 | |
| | focus | 3.34:1 | 7.67:1 | outline 3.34:1 |

Before the fix the boundary was 1.05, 1.11 and 1.10:1 and the placeholder was 4.41, 3.86 and 3.69:1 (dark, light, skin).

### SDK gaps (confirmed during the build; the substitutes are listed in docs/visual-checks/README.md)

| Gap | Substitute |
|---|---|
| no line-clamp prop | inline `-webkit-line-clamp` in `Clamp` |
| no copy chip or button export | `<button data-mc-chip>` with `--ui-inline-code-background` |
| no `::placeholder`, field or focus tokens | one scoped `<style>` in `page-style.tsx` |
| no Card or Section container | `div[data-mc-box]` with tokens |
| no Tooltip | the `title` attribute |
| no split button | two buttons plus the ⋯ `DropdownMenu` |

## Multi-review

The review ran through Orca: codex reviewers on five lenses, a codex verifier, and claude fixers applying fixes serially in this worktree with one commit per fix. The coordinator decided the human-judgment items under the no-questions rule; they are recorded in decision.md ("Review decisions").

| Round | Scope | Findings | Outcome |
|---|---|---|---|
| 1 | full diff `main...HEAD`, lenses: correctness, security, tests, maintainability, spec | 28 raw → 23 deduped. The verifier confirmed all 16 it was given and refuted none | 12 tier 0–1 autofixed (batch 1, 3f0920b..b21804f); 9 tier 2–3 fixed (batch 2, 37e158e..55c60b9); 1 won't fix; 1 dropped |
| 2 | fix commits of round 1 | 5 → 3 regressions (retry after a partial failure re-posting a comment; post-comment re-check errors read as no-write; lock registry growth) | fixed (4733257, 2e4ed47, 651cb80) |
| 3 | fix commits of round 2 | 2 (SQLite query errors after the comment unannotated; restored text crossing a newer event) | fixed (d72e420, 3f76301) |
| 4 | fix commits of round 3 | 2 (search filter dropping the restored text; Undo restoring into a newer event) | fixed with one rule: restore a draft only for the card's current, unfiltered event (b558959) |
| 5 | b558959 | **0** | clean. Verdict: no blocking or human-judgment findings left |

### What was fixed (highlights)

- **Backend:**
  - Per-card (striped) lock across check, comment and unblock for answer and resume.
  - The block event is re-checked before unblock.
  - Errors after the comment carry `step: "unblock"` and `comment_saved: true`.
  - Invalid Unicode now returns 422, and SQLite query errors return 503.
- **Front end:**
  - The `a` shortcut sends the same body as the buttons, including the full lettered text.
  - Retry resume is held with Undo and scoped to its event.
  - `isConflict` no longer matches "conflict" inside a 502 detail.
  - Partial failures say "Comment saved, but the card did not move. Choose again to finish." and choosing again re-sends the identical body.
  - Held decision and review texts name the resulting status.
  - The fallback card shows the undo note.
  - Drafts are restored only for the card's current event.
- **Tooling and tests:**
  - Chromium sandbox on, with `MC_VISUAL_NO_SANDBOX=1` to opt out.
  - The visual scripts allow only the exact harness origin and clean up on a failed launch.
  - The harness binds port 0 and reports its port.
  - The contrast gate checks both states.
  - Stronger page and harness assertions.
  - The vendor `biome.json` is preserved on regeneration.
- **Docs and spec:**
  - The contract regex is fixed.
  - The In flight header scenario is aligned with the split totals (task 6.1).

### Accepted items (not changed)

- **security-3, the live fixture content.** It is committed verbatim except the home directory, as approved in proposal decision 9. It holds library request and Dock ids, not credentials.
- **spec-6, the wording.** The page cannot know the parent count when it predicted 0 open parents, so a ready→todo surprise reads "Sent · back to todo, waits on another card".
- **The cross-process race.** Two separate backend processes resuming the same card are only narrowed (re-check before unblock), because Hermes has no conditional unblock verb. This is documented in docs/contract.md.
- **Approval rows.** Their collapsed Allow and Deny remain immediate gateway calls, not held card writes (decision.md, Build decisions 6).

## Left for a human (dev)

1. **Task 8.3: live check on the Mac mini.**
   - On a throwaway blocked card, confirm each of the following and record the card ids here:
     - Send note leaves it blocked.
     - Send & resume comments and unblocks once; with an open parent it goes to todo.
     - Resume without reply unblocks with no comment.
     - Undo within 10 s writes nothing.
   - Check the reply-box contrast in the real Webapp with devtools (dark, plus one skin).
2. **Phone and Desktop look.** The harness uses stand-in fonts, control sizes and icon glyphs, so check the page in Hermes Desktop and on a phone.
3. **Workflow follow-up (from tasks.md):**
   - Archive `add-mission-control-page` before this change.
   - The chief of staff patches `ask_block_audit.py` to the lettered rule.
   - Open the PR from `mc-ui-rev`; this run did not push.
