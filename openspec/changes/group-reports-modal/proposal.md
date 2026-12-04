# Group Reports by type, open the latest in a viewer, keep history in a run rail

## Why
Reports lists one row per run, so a daily job buries everything else. Mason approved the design in docs/design/reports-modal (variant B).

## What changes
- One Reports row per report type (`job_id`): title, bot, latest time, run count, one-line summary, unread dot.
- A row opens a viewer (centered dialog; full-screen sheet at 640px and below) on the latest run. Earlier runs are a rail (most recent 30, "Show older") and a header stepper, `[` `]` keys.
- Deep link `#/mission-control?report=<job_id>&run=<session_id>` (the host router only matches single-segment routes, so the path form is not viable; AC27 proof in docs/design/reports-modal/ac27-proof).
- Archive / Mark unread act on the viewed run; Continue-with-bot works on any run; opening a run marks only that run read.
- Out of scope (Q3): the failed-run treatment (AC4, AC21), a follow-up card.
