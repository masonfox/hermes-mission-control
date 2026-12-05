# Mark all read in the Reports viewer

## Why
Opening a run marks only that run read, so clearing a daily job's backlog means stepping through every run. Mason asked for a one-click "read all runs" in the Reports viewer (card t_5d14d9fa).

## What changes
- The viewer footer gets a "Mark all read (N)" button: every unread run of the open report type is marked read in one click, through the existing per-run inbox read state (`inbox.read`), optimistic with a revert and a toast on failure. No new storage, no new endpoint.
- N is the number of unread runs in the viewer's run set. With none unread the button stays in place, disabled, labelled "Mark all read" (no layout shift, and the all-read state is visible).
- Scope when a filter is active: the viewer shows one report type. Which types exist is decided by the page's search and bot filter, so the button acts on exactly the runs the viewer (and its rail) lists, never on types the filter hides. Viewer-scoped by design; there is no page-level bulk action.
- Phone: the button is its own full-width row, 44 px high, ordered after Open thread / Mark unread / Archive. In landscape it joins the single action row. Keyboard: a native button in the Tab order, Enter / Space activate it.
- Reuses the footer's ghost button and `--ui-*` tokens; no new colors.
- Out of scope: the Needs-you and In flight sheets, the Reports list rows, archived-run semantics (an archived type's viewer marks that type's runs).

## Impact
`src/ui/report-viewer.tsx`, `src/ui/viewer-style.ts`, `src/ui/page-style.tsx`, `src/i18n/en.ts`, harness scenario `reports-unread`, `scripts/visual/mark-all-read.mjs`, version 0.4.1, rebuilt `desktop/plugin.js`.
