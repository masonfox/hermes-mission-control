# Spec Delta

## ADDED Requirements

### Requirement: Report text renders as markdown
The expanded report body (the full transcript text, or the preview when the full text is unavailable) SHALL render GitHub-flavored markdown: headings, bold, italic, strikethrough, ordered, unordered and nested lists, task lists, tables, links, inline and fenced code, blockquotes and horizontal rules. A single newline SHALL render as a line break. The styling SHALL use the theme variables only. Long lines SHALL wrap, and a table or a code block wider than the report SHALL scroll sideways inside its own box without widening the page.

#### Scenario: Daily Executive Briefing
- **WHEN** the 2026-12-04 Daily Executive Briefing is expanded
- **THEN** "# Executive Briefing - 2026-12-04" is a heading, the eight section titles are sub-headings, the bullets and the numbered priorities are lists, and the Operational Scorecard is a table, with no literal `##`, `**` or `|---|` left in the text

#### Scenario: Wide table and long code line
- **WHEN** a report contains an eight-column table and a fenced code line longer than the report
- **THEN** each scrolls sideways inside its own box and the page has no horizontal scroll, at 1100 px and at 390 px

### Requirement: Report markdown is untrusted
Report text is agent-generated and SHALL be treated as untrusted. It SHALL be rendered through a token-to-element renderer with no HTML injection: raw HTML (block or inline) SHALL appear as literal text. Link targets SHALL be limited to `http:`, `https:` and `mailto:`; any other target SHALL render as plain text. Images SHALL NOT be loaded; an image SHALL render as a link to its source.

#### Scenario: Hostile report
- **WHEN** a report contains `<script>…</script>`, `<img src=x onerror=…>`, `[x](javascript:…)` and `![t](https://tracker.invalid/p.png)`
- **THEN** no `script` or `img` element is created, no `javascript:` link exists, no request is made to tracker.invalid, and the raw tags are visible as text
