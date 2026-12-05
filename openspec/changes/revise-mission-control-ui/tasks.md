> **Superseded in part by `remove-undo-hold`:** the 10-second hold, Undo and flush-on-leave described here were removed; every card write is sent on click. The text below is the record as built at the time.

# Tasks

## 1. Ask-block parser: lettered form

- [x] 1.1 Add the live fixture `tests/ts/fixtures/ask-block/t_4853ea09.reason.txt`: the block-event-3061 reason, verbatim except `/Users/<name>/` → `/Users/example/`. Add a sibling `t_4853ea09.md` recording the source (board, card, event id, read-only query, date). Verify: the file's labeled lines are byte-identical to the source apart from the home directory.
- [x] 1.2 Implement `parseLettered` and the lettered RECOMMEND rule in `src/core/ask-block.ts` (design D6): `AskOption.text`, `recommendationNote`, `lettered`, and the why cap at 2,000. Update the header comment to state the exact rule. Verify: `npm test` passes, with all existing ask-block tests unchanged.
- [x] 1.3 Add tests to `tests/ts/ask-block.test.ts`, verified by `npm test`:
  - the live fixture: keys a/b/c, the exact three labels from the spec, a recommended, rationale "Upload leaves 244…", why longer than 240 characters kept
  - every scenario in `specs/ask-block-convention`: out-of-sequence marker, gap, empty option, five letters, `A)` and `1.` styles, bare letter, `(B)`, letter with no option, "Approve it"
  - `decisionComment('a', label)` equal to the spec's live DECISION line
- [x] 1.4 Document the lettered form wherever the ask-block parser contract is documented (README "Ask block" section and `docs/contract.md`), with the rule text from proposal.md. Verify: the doc's rule matches the spec requirement text.

## 2. Backend: resume route and open parents

- [x] 2.1 Add `open_parents` (count of parents not done, same query family as `_open_parent_children`) to each Needs-you card in `dashboard/kanban_read.py` / `reads.py`, and add the field to `docs/contract.md` and `src/core/types.ts`. Verify: pytest cases for no parents, one open parent plus one done parent (=1), and the read-only proofs in `test_readonly.py` still pass.
- [x] 2.2 Implement `actions.resume(task_id, body)` (design D2): body `{event_id, text?}`, the re-check, comment-once-since-event, then unblock, and the `_result` status. Add the `POST /cards/{card_id}/resume` route in `plugin_api.py`. Verify: `tests/py/test_actions.py` covers each case below against the fake CLI, and the real-CLI integration test on a temp board shows `ready`, and `todo` with an open parent.
  - with text, and without text
  - stale 409
  - comment fails (no unblock run)
  - unblock fails (502 `step: unblock`, comment present)
  - retry after a failed unblock (no second comment)
  - invalid bodies (extra key, NUL, too long, non-int event_id)
- [x] 2.3 Update the static and route tests (`test_static.py`, `test_routes.py`) so `resume` is an allowed POST that reaches only `comment`/`unblock` and no GET reaches it. Update `docs/contract.md` with the route table row and error shapes. Verify: pytest is green and the contract row matches the implementation.

## 3. Core: actions, view-model and chips

- [x] 3.1 Add `resumeCard(cardId, {event_id, text?})` to `src/data/actions.ts` and to the allow-list enumeration in `tests/ts/data-allowlist.test.ts`. Verify: the test "no write outside the allow-list" passes and fails if `resumeCard` is removed from the list.
- [x] 3.2 Add the held-message text to `src/core/view-model.ts`, verified by unit tests for each case:
  - `resumeStatusText(kind, bot, openParents)`: will resume, back to todo with N, stays blocked, will pick it up
  - the post-send correction text when the returned status differs
  - `rowMainAction(item)`: Decision buttons, Reply, Accept/Request changes, Allow/Deny, Open thread
  - `rowMenu(item)`: Resume without reply for blocked cards only
- [x] 3.3 Add the pure `src/core/text-chips.ts` tokenizer (design D5) with `tests/ts/text-chips.test.ts`. Verify by `npm test`:
  - live WHY: one path chip ending `.epub`, `invalid_format` as a code chip
  - `~/x/y`, `C:\a\b`, backticks
  - trailing punctuation excluded
  - a relative path `a/b` is not a chip
  - a 200-character no-extension run stops at whitespace
  - `ENOENT`, `HTTP 502`
- [x] 3.4 Route Send & resume, Send note and Resume without reply through the existing undo runner, with draft restore on Undo and on comment failure, and Retry resume on an unblock failure. Verify: `tests/ts/page-actions.test.ts`, with fake timers and a fake rest client, covers each case below.
  - hold for 10 s, then exactly one POST
  - Undo means zero POSTs and the draft restored
  - flush on page leave sends once
  - 409 refreshes
  - the 502 `step: comment` and `step: unblock` paths show the spec messages
  - Retry posts the same body

## 4. Reply field contrast

- [x] 4.1 Bring the harness to Hermes fidelity: copy the `--dt-input-border`, `--dt-composer-ring`, `--dt-card` and `.desktop-input-chrome` rules (dark, light and one preset skin) from Hermes v0.23.6 `apps/desktop/src/styles.css` into `scripts/harness/harness.css`, with a source comment. Make the stub `Textarea` use that class instead of its invented border. Verify: a harness screenshot of the current build shows the faint field (save it as `docs/visual-checks/before-reply-dark.png`).
- [x] 4.2 Add `scripts/visual/contrast.mjs` (design D4): it measures boundary vs surface, placeholder vs field, and focus vs rest for dark, light and skin, and exits non-zero on a miss. Verify: it fails on the current build.
- [x] 4.3 Add the `data-mc-field` attribute and the page's scoped `<style>` (theme variables only), and render Send & resume and Send note always, disabled with the helper while empty. Tune the mix values until `contrast.mjs` passes in all three themes. Verify: `contrast.mjs` exits 0, the `i18n` and `page-actions` tests cover the disabled state and helper, and `biome ci` is clean.

## 5. Needs-you layout (frame 1 / frame 5)

- [x] 5.1 Make expansion single-item in `src/ui/page-ctl.tsx` / `page.tsx` (expanding one collapses the other; j/k does not expand). Verify: a page test shows two activations leave one expanded, and the j/k focus test still passes.
- [x] 5.2 Rebuild the collapsed row as the D5 grid (tag column, bold title with dim id, meta line with `Rec:`, right-aligned main action and ⋯; phone stacking). Remove the leading chevron and keep the right-edge chevron for the expanded state. Verify: page tests assert the main action fires the same held action as the expanded panel, ⋯ appears only on blocked cards, and the stale wait text alone uses `--ui-yellow`.
- [x] 5.3 Rebuild the expanded item:
  - left: question, lettered full options, clamped WHY/detail with More, the REPLY box and action row
  - right: the recommends panel with the bold recommendation, rationale, stacked buttons, Approve with note, Snooze and the undo note
  - fallback items in one column
  Verify: page tests for the fallback layout and the decision layout, and the undo note reads "You can undo for 10 seconds."
- [x] 5.4 Render chips from `text-chips.ts` in WHY, detail and failed-job errors, with copy-on-activate and the "Copied" toast, falling back to selecting the text. Verify: a page test copies the live path exactly through a fake clipboard, and the keyboard activation (Enter/Space) works.
- [x] 5.5 Update `src/i18n/en.ts` for every new string (Send & resume, Send note, Resume without reply, More actions, helper, held messages, failure messages, Copied, More/Less). Verify: `tests/ts/i18n.test.ts` passes, with no hard-coded user-visible strings in `src/ui`.

## 6. Page chrome, In flight and Reports alignment

- [x] 6.1 Add section headers (codicon plus accent uppercase label, In flight totals right-aligned or wrapped on phone), bordered section containers with thin row separators, and the page eyebrow with Board ↗ / Scheduled jobs ↗ links. Verify: page tests show no count pill in any header and the totals text is unchanged.
- [x] 6.2 Align In flight rows (dot | bot | activity | expand) and Report rows (unread dot | title block) as grids. Verify: the frame-1 harness screenshot shows the text columns aligned, and the existing in-flight and reports tests pass.
- [x] 6.3 Show bot names as lowercase profile names everywhere except the headline's sentence start. Verify: the `headline.test.ts` busy case still reads "Librarian is waiting on 3.", and a view-model test shows meta lines use "librarian".

## 7. Visual check deliverable

- [x] 7.1 Add pinned devDependencies `playwright-core` and `pdfjs-dist` and the `npm run visual` script. Add `scripts/visual/render-frames.mjs` and commit `docs/visual-checks/design/frame-{1,3,5}.png`. Verify: running it twice gives identical files, and `check:bundle` still reports only the SDK and React imports.
- [x] 7.2 Add harness scenarios `frame1`, `frame3` (round-2 sample data verbatim) and `live-fallback` (t_4853ea09, null reason, plus its 3061 ask on a second card). Verify: `tests/ts/harness-serve.test.ts` loads each scenario's summary, and the harness renders them without console errors.
- [x] 7.3 Add `scripts/visual/capture.mjs` and commit the outputs: side-by-side images for frames 1 (desktop, busy, expanded), 3 (desktop, healthy) and 5 (phone, busy, expanded), plus live-fallback dark, light and skin. Verify: `npm run visual` regenerates them with no network and no Hermes login.
- [x] 7.4 Update `docs/visual-checks/README.md`: per frame, the remaining differences and why, and the table of what the SDK cannot do with the substitute used (design D7 list, confirmed or corrected). Verify: every substitute named in the table exists in `src/ui`.

## 8. Integration and release prep

- [x] 8.1 Rebuild `desktop/plugin.js` and run the full chain (`npm run check`, pytest, `hermes plugins validate .`, `openspec validate revise-mission-control-ui --strict`, `npm run visual`). Verify: all green. Record the results in `openspec/changes/revise-mission-control-ui/build-report.md`.
- [x] 8.2 Append the dated supersession note to `openspec/changes/add-mission-control-page/decision.md` ("reply on a card with no buttons is a comment only" → Send note keeps that, and Send & resume adds unblock; see revise-mission-control-ui). Verify: the line is present and the rest of that file is unchanged.
- [ ] 8.3 Live check on the Mac mini (dev): on a throwaway blocked card, check each of the following, recording the card ids in the build report.
  - Send note leaves it blocked.
  - Send & resume comments and unblocks once; with an open parent it goes to todo.
  - Resume without reply unblocks without a comment.
  - Undo within 10 s writes nothing.
  - The reply-box contrast in the real Webapp (dark, plus one skin) meets 3:1 and 4.5:1, using browser devtools.
- [x] 8.4 Bump the package version to 0.2.0 in `plugin.yaml`, `package.json` and the manifest, and add a README changelog entry. Verify: `test_package.py` and `package.test.ts` pass.

## Workflow follow-up

- Archive `add-mission-control-page` before archiving this change: this change's MODIFIED deltas need its specs in `openspec/specs/`, and `openspec validate` reports that archive would otherwise refuse.
- The chief of staff patches `~/.hermes/scripts/ask_block_audit.py` to the lettered rule in proposal.md, and bots re-block with an ask block rather than a null reason.
- Open the PR from `mc-ui-rev`; never merge it from this workflow.
