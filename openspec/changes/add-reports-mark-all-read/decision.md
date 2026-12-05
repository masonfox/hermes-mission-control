# Decision record: add-reports-mark-all-read

- 2026-12-05 (card t_5d14d9fa): Mason asked for a "read all runs" button in the Reports viewer. Disposition: proceed. Single-agent change by the dev bot in a plugin clone on a feature branch.
- Base: PR #20 (phone-sheets) was already merged, so the branch is cut from main (a828cda).
- Decision (filter scope): the card asked for the filtered set. The only filters are the page's search and bot filter, which pick which report types are listed; the viewer shows one type. So the button acts on the open type's runs (what the rail lists), which is the filtered set at the viewer's level. There is no page-level bulk action. Label: "Mark all read (N)" with N the unread runs of that type; "Mark all read" when none.
- Decision (placement): footer action row, beside Mark unread / Archive, not the header. The header on a phone already holds the title, the stepper, Runs and Close. The footer is where the run's other actions live.
- Decision (empty state): disabled rather than hidden, so the footer does not shift and the all-read state stays visible.
- Assumption: archived types use the same button on their runs (same per-run read state).
- Assumption: version bump 0.4.1 (repo convention is a bump per PR).
