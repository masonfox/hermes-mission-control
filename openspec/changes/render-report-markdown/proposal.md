# Proposal: render-report-markdown

## Why

Report bodies in Mission Control (the Daily Executive Briefing, ops infra scout, and every other cron report) are agent-written GitHub-flavored markdown, but the expanded report shows the raw source: literal `##`, `**`, `|---|` and backticks. The 2026-12-04 Daily Executive Briefing (kanban card t_4eb2896e) is the reference case.

## What Changes

Only the text of an expanded report changes. Layout, grouping, expand behavior and the row/panel presentation are untouched (a separate design pass is coming for those).

- The report body (the full transcript text, or the preview when the full text is unavailable) renders as markdown: headings, bold, italic, strikethrough, ordered and unordered lists (nested), task lists (read-only checkboxes), tables, links, inline and fenced code, blockquotes, horizontal rules. Single newlines render as line breaks, because the agents write chat-style lines.
- **Sanitizing by construction.** `marked` only tokenizes the text; the tokens become React elements. There is no `dangerouslySetInnerHTML`, so raw HTML (block or inline) shows as literal text and cannot inject markup or script. Link targets are limited to `http:`, `https:` and `mailto:`; any other target (`javascript:`, `data:`, relative) renders as plain text. Images never load: they render as a link to the source, so opening a report cannot cause a network request.
- **Dark-theme styling** with the existing `--ui-*` variables only, in the page's one scoped `<style>` element (`PAGE_CSS`), so light, dark and custom skins all apply.
- **No overflow.** Text wraps (`overflow-wrap: anywhere`); a table scrolls sideways inside its own box; a code block scrolls sideways. The report panel grid column is `minmax(0, 1fr)` so wide content cannot widen the page (this also stops the reply box being pushed wide by long content).
- **Library:** `marked` 18.4.0 (a lexer, no DOM, ~40 KB minified, actively maintained). Nothing in the project parsed markdown before. DOMPurify is not needed because nothing is ever turned into an HTML string. The committed bundle grows from 94 KB to 156 KB (limit 200 KB); `check:bundle` still passes (only the three allowed imports, no `eval`/`new Function`/dynamic import).

## Non-goals

Layout, grouping, expand behavior, modal/drawer presentation, syntax highlighting, image loading, raw-HTML support, rendering markdown in card bodies or ask blocks (they are not reports).

## Capabilities

### Modified Capabilities

- `reports-feed`: adds "Report text renders as markdown" and "Report markdown is untrusted".

## Impact

`src/ui/markdown.tsx` (new), `src/ui/reports.tsx` (two call sites + two layout-neutral min-width fixes), `src/ui/page-style.tsx` (scoped rules), `desktop/plugin.js` (rebuilt), harness scenario `markdown`, `scripts/visual/markdown.mjs`, tests. Deploy: the plugin loads from the installed `desktop/plugin.js`; reload of the Mission Control page picks it up after the PR is merged into the installed checkout.
