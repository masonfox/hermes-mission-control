# Phone sheets for Needs you and In flight, and an In flight clarity pass

## Why
On a phone, expanding a Needs-you row or a bot row in place pushes the page around and buries the question under the list. Mason approved a mockup (card t_3f180c6e) where a tap opens a full-height sheet instead, with Previous / Next so a queue can be cleared without closing. The same mockup tightens In flight so the rows that matter come first, and shows how long a Needs-you item has waited.

## What changes
- **Phone sheet for Needs you** (narrow width only): tapping a row opens a full-height sheet built on the Reports viewer's sheet pattern. The body is the existing per-type panels, reused. Footer: Previous / "n of N" / Next. After an action is sent the sheet moves to the next item still waiting, or closes when none is left. Desktop is unchanged.
- **Phone sheet for In flight** (narrow only): tapping a bot row opens the same shell with its active cards and scheduled jobs (the two-line job card) and Previous / Next across bots.
- **Needs-you age**: the wait in each row turns amber past 24 h (the amber stale color; never red). The section header shows "oldest <age>".
- **In flight clarity** (desktop and phone): rows ordered by urgency; healthy idle bots with no jobs collapse to one quiet line; a running card shows its elapsed time and last activity when the board payload carries them; next runs read relative ("in 1h 6m") with the clock as tooltip.
- Shared phone sheet shell (`src/ui/sheet.tsx`) extracted from the report viewer's helpers (no behavior change there). Version 0.4.0.

## Non-goals
Profile tiles, a new "done" counter, any change to the desktop Needs-you layout, backend or gateway changes, new polling, the 10-second-hold removal, Reports changes.

## Impact
Front-end only (`src/`, rebuilt `desktop/plugin.js`). Phone row taps change from expand-in-place to a sheet. The row's one-tap main action on a phone is kept. A Desktop reload picks it up; no gateway restart.
