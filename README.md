# Mission Control for Hermes

One page that answers **"What needs me, and is everything else moving?"** across the four Hermes bots
(default, ops, dev, librarian). It works in Hermes Desktop, in the browser Webapp (`hermes webapp`, port
9119) and at phone width.

- **Needs you**: kanban cards blocked on you (block kind `needs_input`, `capability`, or none), cards in
  review, pending approvals and clarify prompts, and scheduled jobs that failed at the failure threshold.
- **In flight**: one row per bot with what it is doing, its scheduled-job health, a quiet note for a
  failure below the threshold, and board totals split into "waiting on you" and "waiting on cards/time".
- **Reports**: the native Inbox (cron reports), openable in place, with a reply box that continues the
  run's own conversation.

It is a lens, not a store: it reads the shared `kanban.db`, each profile's `cron/jobs.json` and the
gateways' Inbox/session calls, writes only through an allow-list of user actions, makes no model calls,
and keeps one small state file (snoozes, archived reports, last visit).

## Install

From the public repository (Git URL), on the machine that runs Hermes:

```sh
hermes plugins install masonfox/hermes-mission-control
```

or open the install link: `hermes://plugin/install?repo=masonfox/hermes-mission-control`.

The package is a Hermes unified package: `plugin.yaml`, `dashboard/manifest.json` +
`dashboard/plugin_api.py` (the backend half) and `desktop/plugin.js` (the page). Installs never build:
`desktop/plugin.js` is the committed esbuild output of `src/`.

## Enable both halves

Both halves are off until you turn them on.

1. **Backend half** (Python, runs in the plugin host): add the plugin to `plugins.enabled`:

   ```sh
   hermes plugins enable hermes-mission-control
   ```

   The gateway mounts it at `/api/plugins/hermes-mission-control/` without a restart.

2. **Page half** (Desktop/Webapp): open **Capabilities → Plugins** and switch on **Mission Control**.
   The switch is **per browser and per device**: it starts off in every new browser, so enable it once
   on each (desktop browser, phone browser, Hermes Desktop).

**Hermes Desktop against a remote backend** (for example Desktop on a laptop connected to the Mac mini):
the desktop half of a unified package is copied automatically only for a local backend, so Capabilities
shows it as "unavailable (remote backend)". Use **Install from Git** in Desktop with the **Desktop**
target checked (or the install link above) to install the page half locally; it then reaches the remote
backend half through `ctx.rest`.

The page appears as **Mission Control** in the sidebar (the native Inbox entry is unchanged).

## The ask-block format (parser contract)

A bot that needs Mason to decide something can start the card's block reason with an _ask block_, so the
card shows a question, one button per option and the bot's recommendation. Nothing else changes: no
schema change, no core change, and a card without an ask block still appears (see "Fallback").

```
ASK: Merge or keep both editions?
OPTIONS: keep-both=Keep both, link as related | merge=Merge editions
RECOMMEND: keep-both
WHY: The Essential Kierkegaard is an anthology containing Fear and Trembling; the editions differ.

(free-text detail for the thread...)
```

Rules (full contract: `openspec/changes/add-mission-control-page/specs/ask-block-convention/spec.md`, with
the lettered form and new limits in `openspec/changes/revise-mission-control-ui/specs/ask-block-convention/spec.md`):

- Only the leading labeled lines are read: `ASK:` (required), then optional `OPTIONS:`, `RECOMMEND:`,
  `WHY:`, then a blank line and free text. Labels match case-insensitively; unknown labels are ignored.
- `OPTIONS:` is `key=Label` pairs separated by `|`; keys are lowercase kebab-case; at most 4 options. The
  lettered form `(A) text (B) text` is also accepted (below).
- `RECOMMEND:` names an option key, or `yes`/`no` for a yes/no question (no `OPTIONS:` line).
- Limits: question 200 characters, option label 60, option text 240, recommendation rationale 240, why
  2,000 (the page clamps long text on display). More than 4 options, or anything invalid, shows the
  question with a reply box and no buttons. A `RECOMMEND` that names an unknown key shows the options with
  no recommendation, marked "recommendation unclear".
- **Keep it tight** (`openspec/changes/fix-recommends-panel-overflow/`): `RECOMMEND:` is one short sentence
  (about 120 characters at most) and option labels about 40, with steps and caveats in the detail after the
  blank line. The page clamps button text to 40 characters (full label in the tooltip and the `DECISION:`
  record) and the recommendation line to 120, and wraps whatever is left inside the panel.
- **Answer written back**: choosing an option adds the card comment `DECISION: <key> (<Label>)` (or
  `DECISION: yes` / `DECISION: no`) followed by any typed note, then unblocks the card once.

### Lettered options

```
ASK: Approve filing the converted EPUB for request 143?
OPTIONS: (A) Upload the EPUB as a new Dock file, then discard 244. (B) Fallback: drop it in book-ingest. (C) Do nothing.
RECOMMEND: A. Upload leaves 244 untouched until the new copy is verified, and B is the fallback.
```

The exact rule (the chief of staff's `ask_block_audit.py` matches it). It applies only to the `OPTIONS:` and
`RECOMMEND:` values of a block that already has an `ASK:` line. The key=label form is unchanged and is tried
first, whenever the OPTIONS value contains `=` before its first `(A)` marker.

- **Lettered OPTIONS.** After trimming, the value must start with `(A)`; `(a)` is also accepted.
  - A marker is `(X)`, where X is the next letter of the alphabet after the previous marker (A, B, C, D, E,
    …, matched case-insensitively). It must be at the start of the value or follow whitespace.
  - Any other parenthesised text is part of the current option's text. For example, `(see C)` is not a
    marker, and neither is `(C)` when B is expected.
  - Option text is the trimmed text between markers.
  - The key is the lowercase letter (`a`, `b`, `c`, `d`).
  - The label is the option text up to and including its first sentence break (`.`, `?` or `!` followed by
    whitespace or the end). A terminal `.` is dropped. The label is capped at 60 characters, with "…" when cut.
  - The full option text (capped at 240) is kept and shown in the expanded item.
  - Fewer than 2 options, or an empty option text, means invalid options: the question is shown with a reply
    box and no buttons. More than 4 means too many options.
- **RECOMMEND with lettered options.** The value matches `^\(?([A-Za-z])\)?(?=[\s.,:;)]|$)`. The letter,
  lowercased, is the key. It must name a parsed option; otherwise the result is "recommendation unclear".
  - Text after the letter and its punctuation is the recommendation rationale (capped at 240), shown in the
    recommends panel.
  - `yes`, `no` or anything else is "recommendation unclear".
- **Never guess.** Options are never read from prose, and no other lettered styles (`A)`, `1.`, `a/b`) are
  accepted.

Choosing a lettered option writes the same record as any option, `DECISION: a (<label>)` plus any note, so the
example above gives `DECISION: a (Upload the EPUB as a new Dock file, then discard 244)`. When the label was cut
or says less than the option, the full option text is written as the first paragraph of the note, so the bot
sees the whole choice.

- **Fallback**: a reason with no ask block shows its first sentence as the question, no buttons and no
  recommendation, a reply box and "Open thread". Options are never guessed from prose. A reply on such a
  card is either **Send & resume** (comment, then unblock) or **Send note** (comment only; the card stays
  blocked).

Rolling the format out to the bots is owned by the chief of staff (default profile), not this repository.

## Known limits

- Only the default kanban board (`<root>/kanban.db`) is read; boards created later are not shown.
- Hermes Desktop and the Webapp only. The legacy web dashboard (`hermes dashboard`) gets an empty
  placeholder; it is not supported.
- Clarify prompts are found by polling (at least every 15 seconds) from each session's "waiting" status,
  because reading a session's open prompts would attach to it (`session.resume` changes session state;
  see `openspec/changes/add-mission-control-page/design.md`, "Carry-in b"). A clarify item therefore
  shows "waiting for your answer" and **Open thread**, and shows the question itself only when this window
  already received the prompt event. Clarify prompts are answered in the thread, not inline.
- A report's full text is read with `session.transcript` (never attaches); on a gateway without that
  capability the page shows the 280-character preview and **Open thread**.
- A failed run's report is kept out of Reports only for the job's latest run; an older failed run's report
  can still appear (`jobs.json` keeps only the last status).
- A one-time schedule counts as a run interval of 24 hours or longer, and a delivery failure counts as a
  failure streak of one, so repeated delivery failures on a frequent job stay a quiet note.
- The page polls (no less than every 15 seconds) and refreshes on gateway events when a socket is
  available; on OAuth remotes it relies on polling alone.
- A profile with no `cron/jobs.json` shows "no scheduled jobs" and counts as healthy; a `jobs.json` that
  exists but cannot be read or parsed shows "job state unavailable", and the headline then never claims
  that nothing needs you.
- **Decision race window (accepted).** Before a decision, review or reply is written, the backend checks
  that the card is still blocked on the same event (else a "this changed" conflict), then runs
  `hermes kanban`. If another device or a bot changes the card in the moment between that check and the
  CLI write (milliseconds; every write is user-initiated), the write can
  land on the newer state. Closing the window needs a compare-and-set (`--expect-event`) verb in Hermes
  core, a follow-up for hermes-agent; this plugin does not change core.
- **Same profile and session ID on two connections (accepted).** If two gateway connections expose a
  profile with the same name and a report or session with the same ID, the page treats them as one item:
  one report row is shown, snooze/archive and keyboard focus apply to both, and an unread change updates
  both. Actions on a single row still go to the row's own connection. Session IDs are random, so this
  needs two backends sharing both a profile name and a session ID.

## Development

```sh
npm ci                  # esbuild, TypeScript, Biome
npm run check           # biome ci, tsc --noEmit, node tests, committed bundle == fresh build
npm run build           # rebuild desktop/plugin.js (commit it)
python -m pip install pytest croniter && python -m pytest   # + fastapi httpx for the route tests
hermes plugins validate . --install-deps   # must print zero failures and zero warnings
```

The design and specs live in `openspec/changes/add-mission-control-page/` and
`openspec/changes/revise-mission-control-ui/`. `npm run visual` re-renders the visual checks in
`docs/visual-checks/` (no network, no Hermes login).

## Changelog

### 0.4.3

- **Acted-on items leave Needs you at once.** A decision, review action, Send & resume, Resume without reply, Retry resume or approval Allow / Deny removes the item (and its count) the moment it is sent, on desktop and in the phone sheet; acting on the only item shows "Nothing needs you" straight away. It stays out until a read that started after the write is in, so a refresh that was already under way cannot bring it back. A failed write puts it back with the usual message and your text. The resulting status ("Sent · librarian will resume") is now a toast. Send note is unchanged: the card stays blocked, so it stays listed.

### 0.4.2

- **Needs-you actions no longer wait 5-10 s.** Answer, reply, resume and review each started the `hermes` CLI as a subprocess (~2 s per start; an answer starts it twice). The verbs now run in-process through `hermes_cli.kanban` (same parser and gates), about 10 ms in total, and fall back to the subprocess when that module cannot be imported.

### 0.4.1

- **Mark all read in the Reports viewer.** The viewer footer has a "Mark all read (N)" button that marks every unread run of the open report type read in one click, through the same per-run read state (no new storage). It is disabled and reads "Mark all read" when nothing is unread. It acts on the type the viewer is showing (the types listed after the page search and bot filter). Phone: its own 44 px row. Needs-you and In flight are unchanged.

### 0.4.0

- **Phone sheets.** On a phone, tapping a Needs-you row or a bot row opens a full-height sheet (the Reports viewer's pattern) instead of expanding in place. Needs-you sheets reuse the existing panels and step with Previous / Next; an action advances to the next item. Desktop is unchanged.
- **Quiet phone rows.** Phone Needs-you rows show only title, id, meta and a chevron: no main-action button and no ⋯. Every action is in the sheet. Desktop rows keep theirs.
- **Color-coded type pills.** The Needs-you type tag is tinted by kind, from host theme colors only: Decision accent, Approval violet (accent mixed with red), Review green, Failed red, Clarify neutral. Amber stays for the age tint. The label is always shown.
- **Roomier phone-sheet actions.** The sheet shows the whole body (no two-line clamp) and pins every action above the Previous / Next footer, so they never scroll away. Options are full-width stacked 48 px buttons (the recommended one filled and marked), Send & resume / Send note sit under a growing reply box with a legible disabled state and the hint as a caption, Snooze and Open thread are an equal pair of 44 px buttons, Resume without reply is a visible button, and Previous / Next are 44 px targets on the content margins. One spacing system (16 px margin, 12 px gaps, 24 px between groups). Desktop is unchanged.
- **Needs-you age.** A wait past 24 hours is amber; the section header shows "oldest <age>".
- **In flight clarity.** Rows ordered by urgency, healthy idle bots with no jobs collapse to one line, a running card shows elapsed time and last activity, next runs read relative ("in 1h 6m") with the clock as tooltip.

### 0.3.7

- **No more 10-second hold.** Every Needs-you action (decisions, reviews, Send & resume, Send note, Resume without reply, Retry) is sent on click. There is no Undo; the row shows "sending…" with the resulting status while the write is out, and a double click still sends once.

### 0.3.2

- **Card-action failures are logged.** A refused or failed card write (answer, reply, resume, review) now logs a WARNING (`hermes_plugins.hermes_mission_control`: card id, HTTP status, step, CLI return code and stderr tail), so it appears in `gateway.log` and `errors.log`.
- **Clearer "Could not send" toast.** A backend that predates the route (404/405 after a plugin update without a gateway restart) says to restart the gateway; a failed `hermes kanban` command points at `errors.log`; anything else keeps the generic message.

### 0.3.0

- **Reports grouped by type.** One row per report type (unread types first, then newest) with a one-line summary. Opening a type shows the latest run in a viewer dialog with a run rail (most recent 30, "Show older"), `[` / `]` stepping, archive and Continue-with-bot on the viewed run, and a deep link `#/mission-control?report=<job>&run=<run>`.

### 0.2.1

- **CI: PR version-bump check.** A pull request must raise the version in `plugin.yaml` (and `package.json`, `dashboard/manifest.json`) above `main` and above any existing `vX.Y.Z` tag, or the `version-bump` job fails and says what to change.

### 0.2.0

- **Resume from the page.**
  - A blocked card's reply box offers **Send & resume** (comment, then unblock; the card goes to ready, or to todo with an open parent) and **Send note** (comment only).
  - The row menu (⋯) adds **Resume without reply**.
  - Every Needs-you card write is sent at once, and the row shows the resulting status while the write is out.
  - New backend route: `POST /cards/{id}/resume`. Needs-you cards gain `open_parents`.
- **Readable reply box.** The field has at least 3:1 boundary and 4.5:1 placeholder contrast in dark, light and a custom skin. The send buttons are always visible, and disabled until text is typed.
- **Round-2 layout.**
  - Dense collapsed Needs-you rows with a right-aligned main action, and one expanded two-column item.
  - Long WHY and detail text is clamped to 2 lines with More, with copyable path and error-code chips.
  - Section headers have icons, and In flight and Reports columns are aligned.
  - Bot names are lowercase.
- **Lettered asks.** `OPTIONS: (A) … (B) …` and `RECOMMEND: A. <rationale>` are parsed deterministically. WHY is kept up to 2,000 characters.
- **Visual check.** `npm run visual` renders the bundle offline next to design frames 1, 3 and 5, and measures the reply-box contrast.

### 0.1.0

- First release: Needs you, In flight and Reports.

## License

MIT
