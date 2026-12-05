# Phone report viewer + phone tap targets (0.3.5)

`node scripts/visual/mobile-viewer.mjs [--base <rev>] [--out <dir>] [--no-assert]` opens a report at 360/390/430 px with a
stand-in for the host's fixed titlebar tools (`?titlebar=1` in the harness) and fails on overlap with them, controls under
44 px, glyphs under 20 px, footer labels under 14 px or clipped, or a last line that is not clear of the footer.
`before/` is d41ed44, `after/` is this change. `audit-{before,after}.json` is the QA audit.js sweep (9 runs: needs-you,
expanded card and light theme at 360/390/430). The harness titlebar is an approximation of the host (24 px tools, 44 px band).
