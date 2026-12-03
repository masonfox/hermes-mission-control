# Proposal

## Why

Mason's first look at the merged Mission Control page (PR #1) found four problems. A reply on a fallback card only adds a comment, so the bot never wakes up: on the live card t_4853ea09 Mason replied and the card had to be unblocked by hand. The reply box is barely visible in dark mode and has no Send button. The page drifted from the round-2 design (frame 1: dense collapsed rows, one two-column expanded item, a tame body). And the live ask block written by a bot (`OPTIONS: (A) … (B) …`, `RECOMMEND: A. …`) is shown as a plain question with no buttons. This change fixes all four before the page is used daily.

## What Changes

1. **Resume from the page.** The reply box on a blocked card gets two actions: **Send & resume** (primary: comment, then unblock, so the card goes `ready`, or `todo` when it still has an open parent) and **Send note** (comment only, card stays blocked). A per-row overflow menu (⋯) adds **Resume without reply** (unblock only). All three are held for 10 seconds with Undo, and the held message states the resulting status, for example "Sent · librarian will resume". Option buttons keep writing `DECISION: …` and unblocking. No complete or archive actions. One new backend route (`POST /cards/{id}/resume`) joins the write allow-list. It uses the existing `comment` and `unblock` verbs, so there is no new CLI verb.
2. **Readable reply box.** The reply box boundary and placeholder meet WCAG contrast (3:1 boundary, 4.5:1 placeholder) in dark, light and one custom skin, using theme variables only. A Send button is always visible and disabled until text is typed. **BREAKING (spec):** this replaces round 2's "Send appears only once text is typed".
3. **Back to the round-2 design.**
   - Needs-you rows are collapsed by default and dense: a type tag column, a bold title with a dim id, a meta line `bot · waiting 2d · Rec: …`, the main action right-aligned, and thin separators.
   - Only one item is expanded at a time, in two columns: question, context and reply on the left; a shaded "<bot> recommends" panel on the right.
   - Long WHY and detail text is clamped to 2 lines with "More". Absolute paths and error codes show as monospace chips that copy on click. Bot names are lowercase.
   - Section headers have an icon. In flight and Reports use the frame-1 column alignment.
   - Verification is side-by-side screenshots (design frame vs the real bundle) for frames 1, 3 and 5. They come from a local fixture harness driven by headless Chromium, are committed under `docs/visual-checks/`, and come with a list of SDK gaps and the substitute used for each.
4. **Lettered options in ask blocks.** The parser accepts the lettered form deterministically. The exact rule follows, so the chief of staff can match it in `ask_block_audit.py`.

### Lettered-option rule (normative text lives in `specs/ask-block-convention`)

The rule applies only to the `OPTIONS:` and `RECOMMEND:` values of a block that already has an `ASK:` line. The key=label form is unchanged and is tried first, whenever the OPTIONS value contains `=` before its first `(A)` marker.

- **Lettered OPTIONS.** After trimming, the value must start with `(A)`; `(a)` is also accepted.
  - A marker is `(X)`, where X is the next letter of the alphabet after the previous marker (A, B, C, D, E, …, matched case-insensitively). It must be at the start of the value or follow whitespace.
  - Any other parenthesised text is part of the current option's text. For example, `(see C)` is not a marker, and neither is `(C)` when B is expected.
  - Option text is the trimmed text between markers.
  - The key is the lowercase letter (`a`, `b`, `c`, `d`).
  - The label is the option text up to and including its first sentence break (`.`, `?` or `!` followed by whitespace or the end). A terminal `.` is dropped. The label is capped at 60 characters, with "…" when cut.
  - The full option text (capped at 240) is kept and shown in the expanded item.
  - Fewer than 2 options, or an empty option text, means invalid options: the question is shown with a reply box and no buttons. More than 4 means too many options.
- **RECOMMEND with lettered options.** The value matches `^\(?([A-Za-z])\)?(?=[\s.,:;)]|$)`. The letter, lowercased, is the key. It must name a parsed option; otherwise the result is "recommendation unclear".
  - Text after the letter and its punctuation is the recommendation rationale (capped at 240), shown in the recommends panel.
  - `yes`, `no` or anything else is "recommendation unclear".
- **Never guess.** Nothing else changes: options are never read from prose, and no other lettered styles (`A)`, `1.`, `a/b`) are accepted.

On the live card (block event 3061) this gives keys `a`, `b` and `c`, with labels "Upload the EPUB as a new Dock file, finalize it, then disca…", "Fallback: drop the EPUB in a fresh /Volumes/book-ingest fol…" and "Do nothing; leave mobi 244 in the Dock". `a` is recommended. The chosen option writes `DECISION: a (<label>)`, exactly as the key=label form does.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

These are existing capabilities from `add-mission-control-page`. That change is merged but not yet archived, so it must be archived first; see tasks "Workflow follow-up".

- `needs-you-queue`:
  - Resume actions: Send & resume, Send note, Resume without reply.
  - The reply box with a visible, gated Send button.
  - Collapsed dense rows, and a single expanded two-column item.
  - The clamped fallback body with chips.
  - Undo semantics for the new writes.
- `mission-control-data-access`: the allow-list gains `resume` (comment then unblock, or unblock only). Needs-you cards carry an open-parent count, so the page can state the resulting status.
- `ask-block-convention`: the lettered OPTIONS/RECOMMEND form and the recommendation rationale. WHY is no longer cut at 240 characters (clamping is now done on display, up to 2,000 characters).
- `mission-control-page`: section headers with icon and alignment, lowercase bot names, reply-field contrast across skins, and the visual-check deliverable.

## Impact

- **Backend:**
  - `dashboard/actions.py` gets `resume()`, which re-checks the card, writes the comment once, then unblocks.
  - `dashboard/plugin_api.py` gets the `POST /cards/{id}/resume` route.
  - `dashboard/kanban_read.py` and `reads.py` add `open_parents` per Needs-you card (read-only, `task_links`).
  - Docs: `docs/contract.md`.
- **Front end:**
  - `src/core/ask-block.ts` (lettered form, rationale, why cap) and a new `src/core/text-chips.ts` (path and error-code tokenizer).
  - `src/core/view-model.ts` (row actions, resulting-status text) and `src/core/undo.ts`, which is reused.
  - `src/data/actions.ts` (`resumeCard`).
  - `src/ui/needs-you.tsx`, `parts.tsx`, `page.tsx`, `in-flight.tsx`, `reports.tsx`, `styles.ts` and `src/i18n/en.ts`.
  - The committed `desktop/plugin.js` is rebuilt.
- **Tests:**
  - `tests/ts/ask-block.test.ts` (live fixture), new chip and row-action tests, `data-allowlist.test.ts` and page-action tests.
  - `tests/py/test_actions.py`, `test_routes.py` and `test_static.py`.
- **Tooling:**
  - The harness gets real Hermes input-chrome tokens and a frame-1 scenario.
  - New `scripts/visual/` (design-frame render, capture, contrast check).
  - New devDependencies `playwright-core` and `pdfjs-dist` (local visual checks only, not bundled).
- **Out of repo:** the chief of staff patches `ask_block_audit.py` to the lettered rule above. No kanban schema or hermes-agent change.
