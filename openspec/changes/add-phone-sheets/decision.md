# Decision record: add-phone-sheets

- 2026-12-05: Mason approved the mockup (`~/.hermes/cache/design/mc-phone-sheets/mockup.html`) and set the scope (card t_3f180c6e). Desktop Needs-you stays as-is (his explicit decision). Disposition: proceed. Single-agent change by the dev bot in a plugin clone on a feature branch (plugin-dev convention).
- Assumption: the age tint uses 24 h as asked; the existing "stale" word and ordering stay at 48 h. A wait between 24 h and 48 h is amber without the word "stale".
- Assumption (superseded 2026-12-05): the phone row keeps its one-tap main action row. Mason's device test of PR #20 reversed this (card t_f526173f): phone rows carry no inline actions (title, id, meta, chevron); the sheet holds every action. Parity checked: main action = the recommended option / Accept / Allow+Deny / Open thread / Reply box in the panel, ⋯ = Resume without reply in the sheet's blocked-card actions. No sheet changes were needed.
- Assumption: Previous / Next wrap around (as in the mockup).
- Assumption (4c): elapsed comes from the board's `since`; there is no last-activity timestamp in the payload, so only the `latest` text is shown. No new polling.
