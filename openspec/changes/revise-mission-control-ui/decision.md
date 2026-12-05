> **Superseded in part by `remove-undo-hold`:** the 10-second hold, Undo and flush-on-leave described here were removed; every card write is sent on click. The text below is the record as built at the time.

# Decision record: revise-mission-control-ui (proposal review)

Date: 2026-12-03. Branch `mc-ui-rev`, off `main` at ac2cf66 (PR #1 merged). This file covers the proposal phase only; no code was changed.

## Reviewed baseline

| Revision | What it is |
|---|---|
| 77f4726 (`docs(openspec): propose revise-mission-control-ui`) on `mc-ui-rev` | proposal.md, design.md, tasks.md, delta specs for needs-you-queue, mission-control-data-access, ask-block-convention, mission-control-page, and this file |

`openspec validate revise-mission-control-ui --strict`: valid. It prints three informational notes: archive would refuse the MODIFIED deltas until `add-mission-control-page` is archived. That ordering is recorded in tasks "Workflow follow-up".

## Evidence gathered (read-only)

- **Live card t_4853ea09** (Mac mini `~/.hermes/kanban.db`, `sqlite3 -readonly` over SSH):
  - Block event 3061 holds the lettered ask (`OPTIONS: (A) … (B) … (C) …`, `RECOMMEND: A. …`, and a WHY of about 650 characters with an absolute path and `invalid_format`).
  - Comment 3101 (desktop) and unblock 3116 show the reply-then-manual-unblock gap.
  - The card was re-blocked with `reason: null` (3124). `ask_block_audit.py --parse t_4853ea09` therefore reports "no ASK line": it reads the current reason.
- **The faint reply box has a real cause.** In Hermes v0.23.6 `apps/desktop/src/styles.css`, `.desktop-input-chrome` gives a 4% (dark) / 7% (light) border alpha and a transparent background. The harness stub hid this with an invented solid border.
- **Design frames:** PDF pages 1, 3 and 5 are frames 1, 3 and 5. They were rendered with pdf.js in headless Chromium for comparison (scratch only, not committed).

## Decisions and assumptions (no questions asked, per the standing rule)

1. **Presentation:** the brief's baseline is adopted (design D1).
   - Send & resume is filled on fallback cards and outlined on cards with decision buttons, so the recommendation stays the only primary action.
   - ⋯ appears only on blocked-card rows, with one entry.
2. **One new route, `POST /cards/{id}/resume`,** with `text` optional, instead of a flag on `/reply`. No new CLI verb.
3. **Every Needs-you card write is held for 10 seconds,** including Send note, which used to be immediate. There is no undo after send, and no re-block verb. Comment-then-unblock order means a failure degrades to "note sent", never to "resumed without the reply".
4. **The held text uses the brief's wording,** "Sent · librarian will resume", even though the action is still pending. The Undo button sits next to it.
5. **`open_parents` is added to Needs-you cards** so the held message can predict ready or todo. The backend's returned status corrects it.
6. **Send buttons are always visible, but disabled while the box is empty.** This supersedes round 2's "Send appears only once text is typed" (marked BREAKING in the proposal).
7. **Contrast:** the SDK `Textarea` is kept, with a scoped `<style>` keyed on `data-mc-field`. Inline style would erase the focus state and cannot reach `::placeholder`. The harness copies the real Hermes input-chrome rules, so measurement reflects the app.
8. **Lettered rule:**
   - Markers follow the alphabet strictly. `(E)` counts as a fifth option, which is too many, so it is never absorbed into option d.
   - `A)`, `1.` and prose are not guessed.
   - The label is the first sentence without its final `.`, capped at 60.
   - The full text and the RECOMMEND rationale are kept, capped at 240.
   - The WHY cap rises from 240 to 2,000, and the page clamps it to 2 lines.
9. **The live fixture is committed verbatim, except the home directory** (`/Users/<name>/` → `/Users/example/`). This keeps a personal path out of the public repository without changing the parser or chip behavior.
10. **Archive order:** `add-mission-control-page` must be archived before this change. This change does not archive anything.
11. **Updating the "comment only" assumption** in `add-mission-control-page/decision.md` is task 8.2: an appended, dated supersession line during the build, not a rewrite.

## Risks carried

- The harness tokens may drift from real Hermes. Task 8.3 checks contrast in the live Webapp.
- Unblocking a capability-blocked card before Mason has done the manual step. Mitigated by Send note and the 10-second Undo.
- Null-reason re-blocks still show a fallback card with no question. This is out of scope; it is a bot-side fix owned by the chief of staff.
- The path-chip rule is a bounded heuristic, and it only changes styling. Tests use the live WHY.
- Two new devDependencies (`playwright-core`, `pdfjs-dist`), used only for visual checks. `check:bundle` guards the bundle.

## Verdicts

- **Proposal author (this agent): proceed** on the proposal commit named above. All four requirement groups in the brief map to spec requirements and tasks with stated verification:
  - Group 1 → needs-you-queue (Send & resume, Send note, Resume without reply, Resume failure is safe, Ten-second undo) and data-access (allow-list, resume ordering, open parents), design D1 to D3, tasks 2, 3.
  - Group 2 → page "Readable reply field", design D4, task 4.
  - Group 3 → needs-you "Collapsed dense rows", "Single expanded item", "Tamed item body", and page "Section headers", "Aligned row columns", "Bot names as written", "Visual check against the design", design D5 and D7, tasks 5 to 7.
  - Group 4 → ask-block "Lettered options", "Lettered recommendation", "Lettered decision record", with the exact rule in proposal.md, design D6, task 1.
- **Coordinator (dev bot): proceed** on 77f4726. Independently checked against the original ask (Mason's comment 189 items 1-4): all four groups map to spec requirements, tasks and verification; non-goals (no complete/archive) kept; lettered-option rule is deterministic and bounded; resume ordering (comment then unblock) fails safe.
  Conditions / notes for the build (not blockers):
  - (a) Lettered decision comment: write `DECISION: a (<label>)` where the label is the truncated label; also include the full option text as the note line so the bot sees the whole choice, not "disca…".
  - (b) The Send-note hold now applies the 10 s undo to a previously immediate action: confirm in tests that a page close during the hold flushes or drops per the existing undo semantics and record which.
  - (c) Verification evidence required at the end: side-by-side screenshots for frames 1, 3, 5, the contrast numbers in dark/light/custom skin, pytest + node tests + npm run check, `openspec validate revise-mission-control-ui --strict`.
  - (d) No archive of add-mission-control-page or this change; never merge.

Disposition: proceed (dev + proposal author agree; no outstanding approval or external prerequisite).

## Build decisions (2026-12-03, apply phase; no questions asked)

1. **Condition (a), the full option text:** the page sends `decision`, `label` (the truncated label) and a `note`. The note is the option's full text, plus a blank line and any typed text (`decisionNote` / `answerNote`). The backend therefore writes `DECISION: a (<label>)` followed by the full choice. A key=label option sends only the typed note, as before.
2. **Condition (b), page close during the hold:** this follows the existing undo semantics. Leaving the page (visibilitychange hidden, or pagehide) **flushes** every held write once, Send note included, and an Undo pressed before that drops it. Test: `page-actions.test.ts` "leaving the page during the hold flushes the held write once".
3. **"Retry resume" and the no-retr- rule:** the i18n test that bans any `retr-` word now allows one string, the user-initiated `actions.retryResume` = "Retry resume", which the spec requires. Every other string is still checked.
4. **One scoped `<style>`:** the allow-list test that bans `<style` now exempts only `src/ui/page-style.tsx` (design D4). The hard-coded-color check still applies to that file.
5. **Errno chips:** chips use a closed list of POSIX errno names instead of bare `E[A-Z]{3,}`. Otherwise "EPUB" in the live WHY would become a chip. Backtick delimiters are dropped from a chip, and the chip copies the inner text.
6. **Collapsed main action when nothing is recommended:**
   - A decision with buttons but no recommendation shows "Reply" (expand and focus), so the row never commits to an option Mason has not seen.
   - The same applies to a review with no RECOMMEND.
   - Approval rows show Allow and Deny. These are immediate gateway calls, as in the expanded panel; they are not card writes, so they are not held.
7. **Meta line period:** "Rec: <label>." gets a final period unless the label already ends in punctuation (spec scenario "Rec: Next ingest."). Frame 1's first row omits it; this is listed as a frame difference.
8. **Resume without reply failure:** with no text there is nothing to keep. An unblock failure is reported as "Could not send. Nothing was changed.", and the row offers no Retry resume. Mason can choose the menu entry again.
9. **Harness React:** the harness used to load React from esm.sh. To meet the no-network rule, a pre-built React 19.1.1 ESM bundle is vendored under `scripts/harness/vendor/` (generated by `scripts/harness/build-vendor.mjs`, with Biome off for that folder). React is not a devDependency, because listing it would switch on Biome's React rules for unchanged code.

## Review decisions (2026-12-03, multi-review round 1; the coordinator decided under the no-questions rule)

1. **Concurrent resume / answer (correctness-4, spec-1, security-1): fix.**
   - A per-card lock in the backend process covers check, comment and unblock.
   - The read-only event check is re-run just before unblock, which returns 409 when the block event changed.
   - A race between separate backend processes is reduced, not removed: Hermes has no conditional unblock verb. This is documented in docs/contract.md.
2. **Live fixture content (security-3): won't fix.** Proposal decision 9 approved committing the event-3061 reason verbatim except the home directory. It holds library request and Dock ids, not credentials.
3. **Partial failures on answer and review (correctness-5, pre-existing): fix.** When the comment step succeeded and a later step failed, the page says "Comment saved, but the card did not move. Choose again to finish." It keeps "Could not send. Nothing was changed." for real no-write failures.
4. **Held decisions and reviews (spec-3): fix.** The held text names the resulting status:
   - decision: "<label> · <bot> will resume" (or "back to todo, waits on N card(s)")
   - review Accept: "card will be marked done"
   - review Request changes: "back to <bot>"
5. **Actual-status correction (spec-6): accepted deviation.** The page cannot know the count when it predicted 0 open parents, so it says "Sent · back to todo, waits on another card" instead of the scenario's "waits on 1 card".
6. **In flight header scenario (spec-7): fix the delta spec.** The scenario's literal "6 blocked · 4 todo …" came from the design text and contradicted task 6.1 ("totals text unchanged"). It now names the split totals line the page keeps.
7. **Retry resume (spec-2, correctness-2): fix.**
   - Retry is held 10 s with Undo like every other card write. It carries no draft.
   - It is shown only while the card still has the block event that failed.

## Review decisions, rounds 2-4 (2026-12-03)

8. **Partial failure, then "choose again":**
   - The saved draft is restored into an empty box, so choosing again rebuilds the identical body and the backend's identical-comment dedup skips the second comment.
   - Errors after the comment carry `step: "unblock"` and `comment_saved: true`. A 409 there refreshes without restoring the text.
9. **Draft restoration rule (rounds 3-4):** every restore path (Undo, no-write failure, partial failure) restores a draft only into an empty box. The card's current block event, from the last successful **unfiltered** board read, must equal the event the held write targeted.
   - Consequence: a consumed draft is not restored once the card has moved to another event, because the old text answered a question that no longer exists.
10. **Backend locks:** a fixed array of 64 striped locks (crc32 of the task id), so the lock set does not grow.
