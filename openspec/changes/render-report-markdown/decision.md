# Decision record: render-report-markdown

Date: 2026-12-04. Branch `mc-report-markdown`, base main 378e2df. Card: Render markdown in Mission Control report bodies (t_4eb2896e). Single-agent change (no Orca worktree: the plugin lives on the Mac mini, not the Windows PC).

## Verdicts
- Scope: matches the ask. Only the report text rendering changes; layout, grouping, expand behavior and modal/drawer are untouched.
- Proceed.

## Decisions
1. **`marked` as lexer, React elements as output, no DOMPurify.** The project had no markdown library. The sanitizing requirement is met structurally (no HTML string is ever produced), which avoids a ~60 KB sanitizer and keeps the bundle at 156 KB of a 200 KB limit. Alternatives: remark/micromark (larger, many packages), a hand-rolled parser (not "well-maintained").
2. **Raw HTML shown as literal text** rather than stripped, so nothing a report says is silently lost.
3. **Images become links; only http, https and mailto links.** Opening a report must not make a network request or run a script.
4. **`breaks: true`.** The agents write chat-style lines (e.g. the two auto-filed count lines of the briefing); strict markdown would join them into one line.
5. **Two layout-neutral min-width fixes in the report panel** (`gridTemplateColumns: minmax(0, 1fr)`, `min-width: 0` on the text box). Without them a wide table or code line widened the whole grid and clipped the reply box. They change nothing when content fits.

## Verification notes
- `desktop-diff` against 378e2df: frames 1 and 3 are 0 px different; the live-fallback shots show 1 px in the pre-existing noise, and the same 1 px appears when the base bundle is compared with itself, so it is not caused by this change.
- The base revision the diff and capture scripts default to (efbbdb0) no longer exists on main; pass `--base 378e2df`.
- Committed screenshots under `docs/visual-checks/` for earlier changes were not regenerated (a local Chrome renders them slightly differently).
