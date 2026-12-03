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

Rules (full contract: `openspec/changes/add-mission-control-page/specs/ask-block-convention/spec.md`):

- Only the leading labeled lines are read: `ASK:` (required), then optional `OPTIONS:`, `RECOMMEND:`,
  `WHY:`, then a blank line and free text. Labels match case-insensitively; unknown labels are ignored.
- `OPTIONS:` is `key=Label` pairs separated by `|`; keys are lowercase kebab-case; at most 4 options.
- `RECOMMEND:` names an option key, or `yes`/`no` for a yes/no question (no `OPTIONS:` line).
- Limits: question 200 characters, option label 60, why 240. More than 4 options, or anything invalid,
  falls back to free text. A `RECOMMEND` that names an unknown key shows the options with no
  recommendation, marked "recommendation unclear".
- **Answer written back**: choosing an option adds the card comment `DECISION: <key> (<Label>)` (or
  `DECISION: yes` / `DECISION: no`) followed by any typed note, then unblocks the card once.
- **Fallback**: a reason with no ask block shows its first sentence as the question, no buttons and no
  recommendation, a reply box and "Open thread". Options are never guessed from prose. A reply on such a
  card is a comment only; the card stays blocked.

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
  CLI write (milliseconds; every write is user-initiated after the 10-second undo hold), the write can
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

The design and specs live in `openspec/changes/add-mission-control-page/`.

## License

MIT
