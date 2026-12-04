// Report-markdown harness scenario (render-report-markdown): the frame3 page with two reports whose full text is
// markdown. "Daily Executive Briefing" carries the real 2026-12-04 briefing; "Markdown sample" covers every GFM
// construct plus a wide table, a long unbroken line and hostile input.
import { BRIEFING_2026_12_04 } from './briefing-fixture.js'

export const MARKDOWN_SAMPLE = `# Markdown sample

Plain paragraph with **bold**, *italic*, ~~strike~~, \`inline code\` and a [link](https://example.com/docs).

## Lists

- first item
- second item with a nested list
  - nested one
  - nested two

1. ordered one
2. ordered two

- [x] a finished task
- [ ] an open task

> A blockquote with **emphasis**.
> It spans two lines.

## Table

| Service | State | Note |
|:--------|:-----:|-----:|
| gateway | ok | \`ai.hermes.gateway\` |
| honcho-api | unhealthy | HTTP unconfirmed |

A wide table must scroll inside its own box:

| Column A | Column B | Column C | Column D | Column E | Column F | Column G | Column H |
|---|---|---|---|---|---|---|---|
| aaaaaaaaaaaaaaaaaaaa | bbbbbbbbbbbbbbbbbbbb | cccccccccccccccccccc | dddddddddddddddddddd | eeeeeeeeeeeeeeeeeeee | ffffffffffffffffffff | gggggggggggggggggggg | hhhhhhhhhhhhhhhhhhhh |

## Code

\`\`\`sh
hermes kanban list --status blocked | grep -v "ask=yes"   # a long line that has to scroll sideways rather than widen the page or wrap mid-token xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
echo "done"
\`\`\`

---

https://example.com/a/very/long/url/that/has/no/spaces/in/it/at/all/and/keeps/going/and/going/and/going/until/it/must/wrap

## Hostile input

<script>document.title = 'pwned'</script>

<img src=x onerror="document.title='pwned'"> [click](javascript:document.title='pwned') ![tracker](https://tracker.invalid/p.png)
`

/** Overrides the inbox/transcripts of a frame3 scenario. `now` is epoch seconds. */
export function withMarkdownReports(base, now) {
  const mk = (session_id, job_id, job_name, ago, preview) => ({
    session_id,
    job_id,
    job_name,
    delivered_at: now - ago,
    unread: false,
    running: false,
    preview
  })
  return {
    ...base,
    inbox: {
      ...base.inbox,
      default: [
        mk(
          '20261204_070000_brief',
          'fb33ded40c55',
          'Daily Executive Briefing',
          4 * 3600,
          '# Executive Briefing - 2026-12-04 Decision required.'
        ),
        mk('20261204_md_sample', 'aa11bb22cc33', 'Markdown sample', 5 * 3600, '# Markdown sample')
      ]
    },
    transcripts: {
      '20261204_070000_brief': BRIEFING_2026_12_04,
      '20261204_md_sample': MARKDOWN_SAMPLE
    }
  }
}
