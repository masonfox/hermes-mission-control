// "Recommends" panel overflow check (t_fb7fb908): opens the long-rec harness scenario (recommendation and option text far
// past the ask-block length guidance) at desktop (1100) and phone (390) width, in dark, and asserts for each decision:
// the panel stays inside the pane, every button and text inside it stays inside the panel, no element is cut off by a
// single-line ellipsis, the pane never scrolls sideways, and the body (question, WHY, reply box) is not overlapped by the
// panel. Writes docs/visual-checks/long-rec/{desktop,mobile}-<card>.png. Offline, uses desktop/plugin.js.

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { CLOCK, launch, openHarness, ROOT, shootPane, startHarness } from './browser.mjs'

const OUT = join(ROOT, 'docs', 'visual-checks', 'long-rec')
mkdirSync(OUT, { recursive: true })

const failures = []
const check = (ok, msg) => {
  if (!ok) failures.push(msg)
}

const CARDS = ['t_7f0a0001', 't_7f0a0002']

const harness = await startHarness()
let browser
try {
  browser = await launch()
  for (const w of ['desktop', 'mobile']) {
    for (const id of CARDS) {
      const v = await openHarness(browser, harness.origin, {
        scenario: 'long-rec',
        theme: 'dark',
        w,
        open: id,
        clock: CLOCK.morning
      })
      const { page } = v
      await page.waitForSelector('[data-mc-rec]', { timeout: 10000 })
      await shootPane(page, join(OUT, `${w}-${id}.png`))
      const m = await page.evaluate(() => {
        const pane = document.querySelector('.pane')
        const panel = document.querySelector('[data-mc-rec]')
        const pr = panel.getBoundingClientRect()
        const paneR = pane.getBoundingClientRect()
        const out = []
        for (const el of panel.querySelectorAll('*')) {
          const r = el.getBoundingClientRect()
          if (r.width === 0 && r.height === 0) continue
          const cs = getComputedStyle(el)
          if (r.right > pr.right + 1 || r.left < pr.left - 1) {
            out.push(
              `${el.tagName} ${(el.textContent ?? '').slice(0, 30)} spills (${Math.round(r.left)}..${Math.round(r.right)} vs ${Math.round(pr.left)}..${Math.round(pr.right)})`
            )
          }
          if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible' && el.tagName !== 'TEXTAREA') {
            out.push(`${el.tagName} ${(el.textContent ?? '').slice(0, 30)} clips horizontally`)
          }
          if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
            out.push(`${el.tagName} ${(el.textContent ?? '').slice(0, 30)} is ellipsised`)
          }
        }
        // The panel must not overlap the body column (the first sibling that is not the panel).
        const col = [...panel.parentElement.children].find(c => c !== panel)
        const cr = col.getBoundingClientRect()
        const overlap = !(
          pr.right <= cr.left + 1 ||
          pr.left >= cr.right - 1 ||
          pr.bottom <= cr.top + 1 ||
          pr.top >= cr.bottom - 1
        )
        return {
          out,
          overlap,
          panelInPane: pr.left >= paneR.left - 1 && pr.right <= paneR.right + 1,
          overflowX: pane.scrollWidth > pane.clientWidth,
          panelW: Math.round(pr.width),
          panelH: Math.round(pr.height)
        }
      })
      const tag = `${w} ${id}`
      check(m.out.length === 0, `${tag}: ${m.out.join('; ')}`)
      check(!m.overlap, `${tag}: panel overlaps the card body`)
      check(m.panelInPane, `${tag}: panel leaves the pane`)
      check(!m.overflowX, `${tag}: page scrolls sideways`)
      check(v.errors.length === 0, `${tag}: console errors: ${v.errors.join(' | ')}`)
      console.log(`${tag}: panel ${m.panelW}x${m.panelH}px, ${m.out.length} problems`)
      await v.close()
    }
  }
} finally {
  if (browser) await browser.close()
  harness.stop()
}
if (failures.length > 0) {
  console.error(`\nlong-rec: ${failures.length} failure(s)\n- ${failures.join('\n- ')}`)
  process.exit(1)
}
console.log('long-rec: ok')
