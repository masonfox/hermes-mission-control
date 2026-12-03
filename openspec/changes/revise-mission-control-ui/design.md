# Design

## Context

See proposal.md for the motivation. This section covers only the current state that shapes the approach.

**Card writes**
- Card writes go through `dashboard/actions.py`. Every action re-checks the card read-only (status plus the latest block or review event id), then runs allow-listed `hermes kanban` verbs.
- `answer` already does "comment once since the block event, then unblock", and retrying it after a failed unblock does not repeat the comment. `reply` is comment-only.
- The page holds decisions and review actions in a 10-second undo queue (`src/core/undo.ts`). `reply` is sent at once, with no hold.

**The live card t_4853ea09** (read-only, Mac mini `kanban.db`)
- Its history shows the gap this change closes. Block event 3061 carried the lettered ask. Mason replied from Desktop (comment 3101), then the card had to be unblocked separately (3116).
- It was later re-blocked with `reason: null` (3124). Today it shows as a fallback card with no question.
- `ask_block_audit.py --parse t_4853ea09` reads the current (null) reason and reports "no ASK line". The lettered text exists only in event 3061.

**Why the reply box is faint**
- The SDK `Textarea` uses the shared `desktop-input-chrome` class in Hermes Desktop (`apps/desktop/src/styles.css`, v0.23.6).
- Its border is `color-mix(var(--dt-composer-ring) var(--dt-input-border), transparent)`. `--dt-input-border` is 7% in light and 4% in dark. The background is 0% of the card, so the field takes the color of whatever it sits on.
- The result is a boundary of about 1.1:1 in dark. The `--ui-stroke-*` tokens are 5 to 10% alpha mixes, so they cannot reach 3:1 either.
- The harness stub `Textarea` has a solid invented border, so the existing harness screenshots hid the problem.

**Layout today**
- Rows have a leading chevron, title, then tag, bot and wait on a meta line.
- More than one row can be expanded at once.
- Section headers are uppercase text over a bottom border, with no icon or container.
- None of this matches frame 1.

**Spec base**
- The base specs live in `openspec/changes/add-mission-control-page/specs/`; that change is merged but not archived, and `openspec/specs/` is empty.
- This change's MODIFIED deltas validate now. Archiving it needs `add-mission-control-page` archived first.

## Goals / Non-Goals

**Goals:**
- One backend route covers both Send & resume and Resume without reply, with the same ordered, idempotent write pattern `answer` already uses.
- Every card write from Needs you uses the same hold, Undo and flush path.
- Reply-field contrast is measured, not eyeballed, against tokens that match real Hermes.
- The visual check is rerunnable on any dev machine with no Hermes login and no network after `npm ci`.

**Non-Goals:**
- No re-block after a resume. There is no `block` verb in the allow-list, and adding one would let the page write block reasons.
- No complete or archive from Needs you.
- No change to Approval, Clarify or Reports actions (Reports keeps its own reply box, which gets only the contrast fix).
- No fix for null-reason re-blocks (see Risks).
- No pixel-perfect match: the Hermes kit sets fonts and control sizes.

## Decisions

### D1. Presentation of the resume actions (baseline adopted)

**On a fallback card** (no decision buttons):
- The reply box is followed by one action row: **Send & resume** (filled), **Send note** (outline), the helper "Type a reply to enable" while empty, then Snooze ▾ and Open thread →.
- The collapsed row's main action is **Reply**, which expands the item and focuses the box.

**On a card with decision buttons:**
- The right-hand recommends panel keeps the option buttons, with the recommended one filled.
- The reply row shows Send & resume and Send note, both outlined, so the panel's recommendation stays the only primary action.
- Typed text still attaches to a chosen option (`DECISION:` plus note).

**The ⋯ menu:**
- Every blocked-card row (collapsed and expanded) has a ⋯ (`kebab-vertical` codicon, `aria-label="More actions"`), right of the main action, built on the SDK `DropdownMenu`.
- v1 has one entry: **Resume without reply**. Other item kinds do not show ⋯, since a menu with no entries is noise.

**Alternatives considered:**
- (a) A single "Send" button with a "Resume after sending" checkbox. Hidden state, easy to miss, and it does not match the label in the brief.
- (b) A split button (Send ▾ → note / resume). The kit has no split button, and the primary meaning would be hidden.
- (c) Putting Resume without reply as a visible button. It is a rare action, and as a visible button it competes with the reply. Rejected.

### D2. One backend route: `POST /cards/{id}/resume`

- Body: `{ event_id: int, text?: string }`. Extra keys are refused. `text` follows the same rules as reply text: trimmed, at most 4,000 characters, no NUL.
- An empty or absent `text` means unblock only.

`actions.resume()` runs in this order:
1. `_check(id, "blocked", event_id, (text,))`, the same read-only re-check `answer` uses. A 409 is returned on a stale card.
2. When there is text and no identical Mason comment exists since the block event, `comment`.
3. `unblock`.
4. `_result(id)` returns `{ ok, card: { id, status } }`. Status is `ready`, or `todo` when parents are open.

- On a failed step the response is 502 with `step: "comment" | "unblock"`.
- `reply` stays as the Send note route, unchanged. `ALLOWED_VERBS` is unchanged.
- The data allow-list gains the `resumeCard` action, and the tests that enumerate writes are updated (`data-allowlist.test.ts`, `test_static.py`).

**Alternative:** add a `resume: true` flag to `/reply`. Rejected: it overloads a route whose spec promise is "comment only", and the allow-list test reads routes by name.

### D3. Undo semantics for Send & resume

All five card writes from Needs you go through the existing undo runner, keyed by item:
- Send & resume, Send note and Resume without reply (all new)
- decisions and review actions (as before)

Send note was immediate; holding it too means there is one rule ("every card write waits 10 seconds") and one place to flush on page leave.

| Moment | What Undo can do | What is on the card |
|---|---|---|
| Held (0 to 10 s) | Cancel entirely. The draft text is restored to the box. | nothing |
| Leaving the page while held | Nothing; the action is flushed once (existing `flushAll`) | comment, then unblock |
| After send | No undo. The message turns into the result. | comment and unblock |

**Failing safe:**
- The comment always comes first, and unblock runs only after the comment succeeded. So a failure can leave "note sent, not resumed", which is exactly Send note. It can never leave "resumed, but the bot cannot see why".
- If the comment fails, nothing was written. The draft is restored and the toast says "Could not send. Nothing was changed."
- If the unblock fails, the toast says "Sent as a note · resume failed", with a Retry resume action. Retry re-sends the same body. The dedup check in D2 skips the comment, so only the unblock runs.
- A 409 refreshes the queue and says the card changed.

**Held message (resulting status):** `view-model.resumeStatusText(action, bot, openParents)` gives:
- Send & resume with `open_parents = 0`: "Sent · librarian will resume"
- Send & resume with open parents above 0: "Sent · back to todo, waits on N card(s)"
- Send note: "Sent · stays blocked"
- Resume without reply: "Resumed · librarian will pick it up"

If the backend's returned `status` contradicts the prediction, a follow-up toast states the actual status. This comes from the open-parent count, a new additive contract field `open_parents` on Needs-you cards, computed by the same query that `kanban_read._open_parent_children` uses.

The wording "Sent · …" while still held follows the brief. The Undo button next to it makes clear the send is pending. This is a known tension, accepted.

### D4. Reply-field contrast

**Placement:** keep the SDK `Textarea`, so it keeps the kit's behavior, autocorrect off and the focus transition. Add a `data-mc-field` attribute and one scoped `<style>` element rendered once by the page.

**Why a style element, not inline style:**
- An inline `border-color` would also override the kit's `:focus` rule and erase the focus state.
- `::placeholder` cannot be set inline.

**Rules** (theme variables only):

| State | Rule |
|---|---|
| Rest | `border-color: color-mix(in srgb, var(--ui-text-tertiary) 70%, transparent)`, `background: var(--ui-bg-elevated)` |
| Hover | `var(--ui-text-tertiary)` |
| Focus | `var(--ui-accent)`, plus a 1px accent outline |
| `::placeholder` | `color: var(--ui-text-tertiary); opacity: 1` |

The selector is `[data-mc-field]` combined with the class, so it outranks `.desktop-input-chrome`.

The exact mix percentages are tuned in the build against the measurement (task group 4), not chosen here. The spec fixes only the thresholds.

**Visible Send:** Send & resume and Send note are always rendered. They are disabled with the helper text while the box is empty.

**Measurement:**
- `scripts/visual/contrast.mjs` loads the harness in headless Chromium for dark, light and one custom skin (the Hermes preset used is recorded in the harness CSS).
- It reads computed colors, composites any alpha over the computed ancestor background, and computes WCAG relative-luminance contrast:
  - boundary against the surrounding row or panel
  - placeholder against the field background
  - focused boundary against the resting boundary
- It exits non-zero below 3:1, 4.5:1 or a visible focus difference.

**Harness fidelity:**
- The harness CSS gains the real `--dt-input-border`, `--dt-composer-ring`, `--dt-card` and the `.desktop-input-chrome` rules, copied from Hermes v0.23.6 `styles.css` (dark, light and the preset skin).
- The stub `Textarea` adds the `desktop-input-chrome` class instead of its invented solid border. The harness then shows today's faint field before the fix.

**Alternatives considered:**
- An outline-only wrapper div. It double-borders when the kit fixes its chrome.
- Asking for an SDK token change. Out of repo, and still needed later.

### D5. Row and section layout (frame 1, 3, 5)

**Collapsed Needs-you row:** a CSS grid with `grid-template-columns: 84px 1fr auto` on desktop.
- Column 1: the type tag (a neutral outline pill).
- Column 2: the title (600 weight) with the dim id, then the meta line `bot · waiting 2d · <line> · Rec: …`. The wait text is amber only when stale.
- Column 3: the main action and ⋯.
- At phone width the grid becomes one column: tag, bot and wait on the first line, then the title, the meta line, and the actions left-aligned (frame 5).
- No leading chevron. The expanded state keeps the tint and a small chevron at the right edge (as the existing keyboard spec requires); the focus left bar is unchanged.

**Single expanded item:** `page-ctl` replaces its expanded set with a single id. `activate(id)` toggles it, and j/k only move focus.

**Expanded item:**
- Left column: the question (500 weight), the lettered options' full text (when present), the clamped WHY and detail, the REPLY label and box, then the action row.
- Right column (260px, `--ui-bg-quaternary`):
  - the uppercase "<bot> recommends" label
  - the recommendation in bold, plus the rationale (clamped to 2 lines)
  - buttons stacked at full width
  - Approve with note (yes/no), Snooze ▾
  - "You can undo for 10 seconds."
- At phone width the panel stacks first (as today).

**Clamp:** `display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden` inline, with a "More" / "Less" text button. It shows only when `scrollHeight > clientHeight`, measured after layout.

**Chips:** a new pure `src/core/text-chips.ts` with `tokenize(text) → Array<{kind: 'text'|'path'|'code', value}>`, deterministic, left to right, longest match first:
- **Backticked spans:** `` `…` `` becomes a chip (path or code by content).
- **Absolute paths:**
  - A start of `/`, `~/`, or a drive letter (`C:\` / `C:/`), at the start of the text or after whitespace or `(` / `"` / `'`.
  - At least two path separators after the root.
  - The path ends at whitespace. The exception: when the last segment contains spaces, the match extends to the first `.<ext>` (1 to 5 alphanumerics) that is followed by whitespace, `)`, `,`, `;`, `:` or the end. The extension may not span more than 120 characters or a line break.
  - Trailing `.`, `,` and `)` are excluded.
- **Error codes:**
  - `lower_snake` identifiers with at least one underscore (`invalid_format`)
  - `UPPER_SNAKE` (`ERR_HTTP_HEADERS_SENT`)
  - errno names (`E[A-Z]{3,}`: `ENOENT`)
  - the forms `HTTP 4xx` / `5xx`
- A chip is a `<button>` styled with `--ui-inline-code-background` and the mono font. Activating it calls `navigator.clipboard.writeText` and shows the toast "Copied". When the clipboard is unavailable, the text is selected and the toast says "Press Ctrl+C to copy".

**Section header:** a codicon (`inbox` for Needs you, `pulse` for In flight, `mail` for Reports), then an 11px uppercase label in `--ui-accent` with letter-spacing. In flight's totals are right-aligned as a dim line. Every section body is a 1px `--ui-stroke-secondary` bordered container with radius 6, and rows inside it are separated by `--ui-stroke-tertiary`.

**Page header:** the "MISSION CONTROL" eyebrow plus Board ↗ and Scheduled jobs ↗ links, as in frames 1 and 3, where the routes exist. The existing link helpers are reused.

**In flight row:** a grid of `14px 76px 1fr auto` (dot, bot, activity, expand). **Report row:** a grid of `14px 1fr` (unread dot, title block).

**Bot names:** the view-model uses the raw profile name everywhere. `headline.ts` capitalizes only the sentence-initial bot name.

### D6. Parser changes (exact rule in proposal.md and the ask-block spec)

- `parseOptions` tries key=label first. When the trimmed value matches `^\([Aa]\)` and has no `=` before that marker, it uses `parseLettered`.
- `parseLettered` is a single left-to-right scan that tracks the expected next letter. It needs no regex backtracking.
- `AskOption` gains optional `text` (the full text, capped at 240). `AskBlock` gains `recommendationNote` (capped at 240) and `lettered: boolean`.
- The `why` cap rises from 240 to 2,000, and the UI clamps it.
- The key=label path is unchanged, and so are all existing tests.

**Live fixture:**
- `tests/ts/fixtures/ask-block/t_4853ea09.reason.txt` holds the block reason from event 3061, verbatim, except that the home directory `/Users/<name>/` is replaced with `/Users/example/`. That keeps personal paths out of the public repository; the chip and parser behavior are unchanged, since the path keeps its shape.
- The source is recorded in the fixture's sibling `.md`.

The chief of staff patches `~/.hermes/scripts/ask_block_audit.py` to the same rule. This repo does not depend on that script.

### D7. Visual check

Two new devDependencies, `playwright-core` (pinned) and `pdfjs-dist` (pinned). The browser is found from `PLAYWRIGHT_CHROMIUM_PATH`, else the Playwright cache, else a clear error. No download at run time.

| Script | What it does |
|---|---|
| `scripts/visual/render-frames.mjs` | Renders PDF pages 1, 3 and 5 of `docs/design/Mission Control — Design Directions.pdf` (one frame per page) to `docs/visual-checks/design/frame-{1,3,5}.png`. Run once; output committed. |
| `scripts/visual/capture.mjs` | Starts `scripts/harness/serve.mjs` on a free port, loads `?scenario=frame1&theme=dark` (and `frame3`, then `frame5&w=phone`, with the expanded item opened through `?keys=`), screenshots the built page at the frame's width, and composes `docs/visual-checks/frame-{1,3,5}-side-by-side.png` (design left, built right) through a tiny HTML page. |
| `scripts/visual/contrast.mjs` | D4. |

- `npm run visual` runs all three.
- New harness scenarios `frame1` / `frame3` reproduce the round-2 sample data exactly: the four items, bots and times from the design text. The existing `busy` / `healthy` / `degraded` scenarios stay.
- A `live-fallback` scenario adds the t_4853ea09 card (null reason now; ask text in a second card using event 3061's reason) for the tamed-body screenshots.
- `docs/visual-checks/README.md` lists each frame, what differs and why, and the SDK-gap table. Expected gaps (confirmed during the build):
  - no line-clamp prop (inline `-webkit-line-clamp`)
  - no copy chip or copy button export (a `<button>` with tokens)
  - no `::placeholder` or field tokens (scoped `<style>`)
  - no Card or Section container (a div with tokens)
  - no Tooltip (`title`)
  - no split button (D1)

### D8. decision.md update

- `add-mission-control-page/decision.md` keeps its history. A dated line is appended under "Key assumptions": the "reply on a card with no buttons is a comment only" assumption is superseded by this change, and Send note keeps that behavior.
- This change's own `decision.md` records the verdict.

## Risks / Trade-offs

- **Harness tokens drift from real Hermes,** so contrast passes in the harness but fails in the app. → The tokens are copied from v0.23.6 with the source line noted. Task 7.2 checks the reply box in real Hermes (Webapp, dark) with the browser's contrast tool. The scoped rule uses only `--ui-*` tokens, which Hermes guarantees across skins.
- **Unblocking moves a card the bot may not be ready to act on** (for example a capability block where Mason has not finished the manual step). → Send note stays one click away. The held message names the outcome, and there are 10 seconds to undo.
- **No undo after send.** → Stated in the panel text and in the spec. Re-blocking stays a bot or CLI action.
- **Null-reason re-blocks** (t_4853ea09 today) show a fallback card with no question. → Out of scope. Noted for the chief of staff: bots should re-block with an ask block. A follow-up could show the latest bot comment's first sentence.
- **The path heuristic can over- or under-match** prose that contains slashes. → It needs an absolute root and two separators, and the extension rule is bounded to 120 characters. Chips only change styling and copy; the text is never altered.
- **The "Sent ·" wording while still held** could read as already sent. → The Undo button sits next to it. Mason's brief chose this wording.
- **Archive ordering:** this change's MODIFIED deltas need the base specs. → Workflow follow-up: archive `add-mission-control-page` first.
- **Two new devDependencies.** → They are dev-only, never bundled, and `check:bundle` still asserts that the bundle imports only `@hermes/plugin-sdk` and React.

## Migration Plan

- The contract gains the `open_parents` field and the `POST /cards/{id}/resume` route. Both are additive: an older page ignores the field, and an older backend returns 404 on the route. The page then shows "Could not send. Nothing was changed." and nothing is written.
- The bundle and backend ship together in one package version (0.2.0).
- Rollback: reinstall 0.1.x. No state file or schema migration.
