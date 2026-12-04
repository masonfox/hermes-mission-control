// Report markdown check (render-report-markdown): opens the real 2026-12-04 Daily Executive Briefing and the
// "Markdown sample" report in the harness, in dark, at desktop and 390 px phone width, asserts the structure, and
// writes docs/visual-checks/markdown/{briefing,sample}-{desktop,mobile}.png. Offline, uses desktop/plugin.js.
// Asserts: headings, lists, links, a table and a code block rendered as elements; no raw "##" or "**" left in the
// briefing; hostile input inert (no <script>/<img>, no javascript: link, document.title unchanged); the page never
// scrolls sideways; the wide table and the long code line scroll inside their own boxes.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { CLOCK, launch, openHarness, ROOT, shootPane, startHarness } from './browser.mjs'

const OUT = join(ROOT, 'docs', 'visual-checks', 'markdown')
mkdirSync(OUT, { recursive: true })

const failures = []
const check = (ok, msg) => {
  if (!ok) failures.push(msg)
}

async function view(browser, origin, w, title, file) {
  const v = await openHarness(browser, origin, {
    scenario: 'markdown',
    theme: 'dark',
    w,
    open: title,
    clock: CLOCK.morning
  })
  const { page } = v
  await page.waitForSelector('[data-mc-md]', { timeout: 10000 })
  await shootPane(page, join(OUT, file))
  return v
}

const harness = await startHarness()
let browser
try {
  browser = await launch()
  for (const w of ['desktop', 'mobile']) {
    // The real briefing.
    const b = await view(browser, harness.origin, w, 'Daily Executive Briefing', `briefing-${w}.png`)
    const info = await b.page.evaluate(() => {
      const md = document.querySelector('[data-mc-md]')
      const pane = document.querySelector('.pane')
      return {
        h1: md.querySelectorAll('h1').length,
        h2: [...md.querySelectorAll('h2')].map(h => h.textContent),
        li: md.querySelectorAll('li').length,
        ol: md.querySelectorAll('ol').length,
        strong: md.querySelectorAll('strong').length,
        table: md.querySelectorAll('table').length,
        code: md.querySelectorAll('code').length,
        text: md.textContent,
        overflowX: pane.scrollWidth > pane.clientWidth
      }
    })
    check(info.h1 === 1, `${w} briefing: expected 1 h1, got ${info.h1}`)
    check(info.h2.length === 8, `${w} briefing: expected 8 h2, got ${info.h2.length}`)
    check(info.li > 10 && info.ol === 1, `${w} briefing: lists (li=${info.li}, ol=${info.ol})`)
    check(info.strong > 5 && info.table === 1 && info.code > 3, `${w} briefing: strong/table/code missing`)
    check(!/(^|\n)#{1,6} |\*\*|\|---/.test(info.text), `${w} briefing: raw markdown syntax left in the text`)
    check(!info.overflowX, `${w} briefing: page scrolls sideways`)
    check(b.errors.length === 0, `${w} briefing: console errors: ${b.errors.join(' | ')}`)
    await b.close()

    // The sample.
    const s = await view(browser, harness.origin, w, 'Markdown sample', `sample-${w}.png`)
    const m = await s.page.evaluate(() => {
      const md = document.querySelector('[data-mc-md]')
      const pane = document.querySelector('.pane')
      const wide = [...md.querySelectorAll('[data-mc-md-table]')].map(t => ({
        scrolls: t.scrollWidth > t.clientWidth,
        fits: t.getBoundingClientRect().right <= pane.getBoundingClientRect().right + 1
      }))
      const pre = md.querySelector('pre')
      return {
        wide,
        pre: { scrolls: pre.scrollWidth > pre.clientWidth, text: pre.textContent },
        tasks: [...md.querySelectorAll('input[type=checkbox]')].map(i => i.checked),
        blockquote: md.querySelectorAll('blockquote').length,
        links: [...md.querySelectorAll('a')].map(a => a.getAttribute('href')),
        hostile: {
          script: md.querySelectorAll('script').length,
          img: md.querySelectorAll('img').length,
          title: document.title
        },
        overflowX: pane.scrollWidth > pane.clientWidth
      }
    })
    check(m.wide.length === 2, `${w} sample: expected 2 tables, got ${m.wide.length}`)
    check(m.wide[1]?.scrolls && m.wide.every(t => t.fits), `${w} sample: wide table must scroll inside its box`)
    check(m.pre.scrolls && m.pre.text.includes('hermes kanban list'), `${w} sample: code block must scroll sideways`)
    check(JSON.stringify(m.tasks) === '[true,false]', `${w} sample: task list ${JSON.stringify(m.tasks)}`)
    check(m.blockquote === 1, `${w} sample: blockquote`)
    check(
      !m.links.some(h => !/^(https?:|mailto:)/.test(h ?? '')),
      `${w} sample: unsafe link ${JSON.stringify(m.links)}`
    )
    check(
      m.hostile.script === 0 && m.hostile.img === 0 && m.hostile.title !== 'pwned',
      `${w} sample: hostile input not inert`
    )
    check(!m.overflowX, `${w} sample: page scrolls sideways`)
    check(s.errors.length === 0, `${w} sample: console errors: ${s.errors.join(' | ')}`)
    await s.close()
  }
} finally {
  if (browser) await browser.close()
  harness.stop()
}

if (failures.length > 0) {
  for (const f of failures) console.error(`markdown: FAIL ${f}`)
  process.exit(1)
}
console.log('markdown: ok (briefing + sample, desktop + mobile; screenshots in docs/visual-checks/markdown/)')
