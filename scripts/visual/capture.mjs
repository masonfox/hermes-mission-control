// Captures the built page in the harness and composes it next to the design frames (design D7, task 7.3).
//   docs/visual-checks/built/frame-{1,3,5}.png        the harness render of each frame
//   docs/visual-checks/frame-{1,3,5}-side-by-side.png design (left) and built (right)
//   docs/visual-checks/live-fallback-{dark,light,skin}.png  the live t_4853ea09 pair, the event-3061 ask expanded
// Uses the committed desktop/plugin.js. No network (only 127.0.0.1 is reachable) and no Hermes login.
// Needs docs/visual-checks/design/frame-*.png (scripts/visual/render-frames.mjs).

import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CLOCK, launch, openHarness, PANE_WIDTHS, ROOT, startHarness } from './browser.mjs'

const OUT = join(ROOT, 'docs', 'visual-checks')
const BUILT = join(OUT, 'built')
const DESIGN = join(OUT, 'design')

/** The decision the design shows expanded in frames 1 and 5. */
const FRAME_OPEN = 't_3b3fb006'
/** The live-fallback card whose body carries the event-3061 ask (see scripts/harness/fixtures.js). */
const LIVE_ASK = 't_4853e306'

const FRAMES = [
  { n: 1, scenario: 'frame1', w: 'desktop', open: FRAME_OPEN, clock: CLOCK.morning, label: 'desktop, busy, expanded' },
  { n: 3, scenario: 'frame3', w: 'desktop', open: null, clock: CLOCK.afternoon, label: 'desktop, healthy' },
  { n: 5, scenario: 'frame1', w: 'phone', open: FRAME_OPEN, clock: CLOCK.morning, label: 'phone, busy, expanded' }
]

/** Screenshots the whole plugin pane: grows the viewport until the page's own scroller no longer scrolls. */
async function shootPane(page, path) {
  const contentHeight = await page.evaluate(() => {
    const pane = document.querySelector('.pane')
    let max = pane.clientHeight
    for (const el of pane.querySelectorAll('*')) {
      const oy = getComputedStyle(el).overflowY
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) {
        max = Math.max(max, el.scrollHeight + (pane.clientHeight - el.clientHeight))
      }
    }
    return max
  })
  const bar = await page.evaluate(() => document.querySelector('.bar').getBoundingClientRect().height)
  const size = page.viewportSize()
  await page.setViewportSize({ width: size.width, height: Math.ceil(contentHeight + bar + 2) })
  await page.waitForTimeout(150)
  return page.locator('.pane').screenshot({ path, animations: 'disabled' })
}

function dataUrl(file) {
  return `data:image/png;base64,${readFileSync(file).toString('base64')}`
}

/** A tiny HTML page: design on the left, built on the right, each at the built pane's width. */
function sideBySide(frame, designFile, builtFile, width) {
  const col = (title, src) =>
    `<figure><figcaption>${title}</figcaption><img src="${src}" style="width:${width}px"></figure>`
  return `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; padding: 16px; background: #2b2d31; color: #e8e9ec; font: 13px/1.4 system-ui, sans-serif;
      display: inline-flex; gap: 16px; align-items: flex-start; }
    figure { margin: 0; } figcaption { margin: 0 0 8px; font-weight: 600; } img { display: block; }
  </style>
  ${col(`Design — frame ${frame.n} (${frame.label})`, dataUrl(designFile))}
  ${col(`Built — harness ?scenario=${frame.scenario}&w=${frame.w} (committed desktop/plugin.js)`, dataUrl(builtFile))}`
}

async function main() {
  for (const f of FRAMES) {
    const file = join(DESIGN, `frame-${f.n}.png`)
    if (!existsSync(file)) throw new Error(`missing ${file}: run node scripts/visual/render-frames.mjs first`)
  }
  mkdirSync(BUILT, { recursive: true })
  const harness = await startHarness()
  // Each resource is released even if a later one fails to start or to close.
  let browser
  try {
    browser = await launch()
  } catch (e) {
    harness.stop()
    throw e
  }
  let failed = false
  try {
    const shots = [
      ...FRAMES.map(f => ({ ...f, theme: 'dark', file: join(BUILT, `frame-${f.n}.png`) })),
      ...['dark', 'light', 'skin'].map(theme => ({
        scenario: 'live-fallback',
        theme,
        w: 'desktop',
        open: LIVE_ASK,
        clock: CLOCK.morning,
        file: join(OUT, `live-fallback-${theme}.png`)
      }))
    ]
    for (const s of shots) {
      const { page, errors, close } = await openHarness(browser, harness.origin, s)
      await shootPane(page, s.file)
      if (errors.length > 0) {
        failed = true
        console.error(`capture: console errors in ${s.scenario}/${s.theme}/${s.w}:\n  ${errors.join('\n  ')}`)
      }
      await close()
      console.log(`capture: wrote ${s.file}`)
    }
    const page = await browser.newPage()
    for (const f of FRAMES) {
      const width = PANE_WIDTHS[f.w]
      await page.setContent(sideBySide(f, join(DESIGN, `frame-${f.n}.png`), join(BUILT, `frame-${f.n}.png`), width))
      await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())))
      const file = join(OUT, `frame-${f.n}-side-by-side.png`)
      await page.locator('body').screenshot({ path: file })
      console.log(`capture: wrote ${file}`)
    }
  } finally {
    try {
      await browser.close()
    } finally {
      harness.stop()
    }
  }
  if (failed) process.exit(1)
}

await main()
