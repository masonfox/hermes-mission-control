// Captures the built page in the harness and composes it next to the design frames (design D7, task 7.3).
//   docs/visual-checks/built/frame-{1,3,5}.png        the harness render of each frame
//   docs/visual-checks/frame-{1,3,5}-side-by-side.png design (left) and built (right)
//   docs/visual-checks/live-fallback-{dark,light,skin}.png  the live t_4853ea09 pair, the event-3061 ask expanded
//   docs/visual-checks/mobile/{needs-you,in-flight}-after.png  the 390 px phone sections (scenario mobile, ops expanded
//                                                     in In flight), from the working desktop/plugin.js
//   and, on a fresh page after the mobile shots, a real click on the phone "Arm it" of t_9f2c1a77 (row stays collapsed,
//   status text shows)
//   with --before, also docs/visual-checks/mobile/{needs-you,in-flight}-before.png from the base bundle
//   (`git show <rev>:desktop/plugin.js`, rev from --base, default efbbdb0), served via MC_PLUGIN_BUNDLE
// Uses the committed desktop/plugin.js. No network (only 127.0.0.1 is reachable) and no Hermes login.
// Needs docs/visual-checks/design/frame-*.png (scripts/visual/render-frames.mjs).

import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  baseBundle,
  baseRev,
  CLOCK,
  growToContent,
  launch,
  openHarness,
  PANE_WIDTHS,
  ROOT,
  shootPane,
  startHarness
} from './browser.mjs'

const OUT = join(ROOT, 'docs', 'visual-checks')
const BUILT = join(OUT, 'built')
const DESIGN = join(OUT, 'design')
const MOBILE = join(OUT, 'mobile')

/** The decision the design shows expanded in frames 1 and 5. */
const FRAME_OPEN = 't_3b3fb006'
/** The live-fallback card whose body carries the event-3061 ask (see scripts/harness/fixtures.js). */
const LIVE_ASK = 't_4853e306'

const FRAMES = [
  { n: 1, scenario: 'frame1', w: 'desktop', open: FRAME_OPEN, clock: CLOCK.morning, label: 'desktop, busy, expanded' },
  { n: 3, scenario: 'frame3', w: 'desktop', open: null, clock: CLOCK.afternoon, label: 'desktop, healthy' },
  { n: 5, scenario: 'frame1', w: 'phone', open: FRAME_OPEN, clock: CLOCK.morning, label: 'phone, busy, expanded' }
]

/** The smallest tap target allowed in the phone action row (needs-you-queue "Phone tap targets"). */
const MIN_TAP = 44
/** The lowest effective opacity (the element's times all its ancestors') a required phone control may have. */
const MIN_OPACITY = 0.9

/**
 * Measures the phone tap targets (task 6.4) with Playwright boundingBox. Each expected control of the mobile fixture
 * must be present once in its row, visible, at an effective opacity (product over it and its ancestors) of at least
 * 0.9, and at least 44 x 44 px: ⋯ and the main action ("Arm it") of the blocked dead-man's-switch decision, Allow and
 * Deny on the approval, Accept on the review and Open thread on the failed job. Every other visible control in a
 * phone action row is size-checked too. Returns the failures.
 */
async function measureTapTargets(page) {
  const failures = []
  const row = text => page.locator('[data-mc-row]').filter({ hasText: text }).first()
  const actions = text => row(text).locator('[data-mc-phone-actions]')
  const decision = actions('t_9f2c1a77')
  const approval = actions('Rotate backup keys')
  const named = [
    ['⋯ (More actions)', decision.getByRole('button', { name: 'More actions', exact: true })],
    ['main action (Arm it)', decision.getByRole('button', { name: 'Arm it', exact: true })],
    ['approval Allow', approval.getByRole('button', { name: 'Allow', exact: true })],
    ['approval Deny', approval.getByRole('button', { name: 'Deny', exact: true })],
    ['review Accept (t_4e7b2d90)', actions('t_4e7b2d90').getByRole('button', { name: 'Accept', exact: true })],
    ['failed Open thread', actions('BookOrbit Book Dock Triage').getByRole('button', { name: /^Open thread/ })]
  ]
  for (const [label, loc] of named) {
    const found = (await loc.count()) === 1
    const box = found && (await loc.isVisible()) ? await loc.boundingBox() : null
    if (box === null) {
      failures.push(`${label}: ${found ? 'hidden' : 'not found'}`)
      continue
    }
    const size = `${Math.round(box.width)} x ${Math.round(box.height)} px`
    const opacity = await loc.evaluate(el => {
      let o = 1
      for (let n = el; n !== null; n = n.parentElement) o *= Number.parseFloat(getComputedStyle(n).opacity)
      return o
    })
    console.log(`capture: tap target ${label}: ${size}, opacity ${opacity}`)
    if (box.width < MIN_TAP || box.height < MIN_TAP)
      failures.push(`${label}: ${size}, under ${MIN_TAP} x ${MIN_TAP} px`)
    if (!(opacity >= MIN_OPACITY)) failures.push(`${label}: effective opacity ${opacity} below ${MIN_OPACITY}`)
  }
  const all = page.locator('[data-mc-phone-actions] button')
  const n = await all.count()
  if (n === 0) failures.push('no [data-mc-phone-actions] controls rendered')
  for (let i = 0; i < n; i++) {
    const b = all.nth(i)
    const box = await b.boundingBox()
    if (box !== null && (box.width < MIN_TAP || box.height < MIN_TAP)) {
      const name = ((await b.getAttribute('aria-label')) ?? (await b.textContent()) ?? '').trim()
      failures.push(
        `${name}: ${Math.round(box.width)} x ${Math.round(box.height)} px, under ${MIN_TAP} x ${MIN_TAP} px`
      )
    }
  }
  if (failures.length === 0)
    console.log(`capture: all ${n} phone action controls are at least ${MIN_TAP} x ${MIN_TAP} px`)
  return failures
}

/**
 * Checks the In-flight totals chips at 390 px (in-flight "Phone totals"): the mobile fixture's five chips form two
 * columns over three rows, placed row-major in DOM order (chips 1-2 in row 1, 3-4 in row 2, chip 5 alone in row 3's
 * left column), no two chip rectangles overlap, and each chip's text stays on one line (white-space nowrap, no overflow, one line box,
 * the height of one line). Returns the failures.
 */
async function measureChips(page) {
  const chips = await page.locator('[data-mc-chips] > span').evaluateAll(els =>
    els.map(el => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      const range = document.createRange()
      range.selectNodeContents(el)
      const px = v => Number.parseFloat(v) || 0
      const oneLine =
        px(cs.lineHeight) + px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth)
      return {
        text: el.textContent,
        left: Math.round(r.left),
        top: Math.round(r.top),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
        height: r.height,
        oneLine,
        nowrap: cs.whiteSpace === 'nowrap',
        overflow: el.scrollWidth > el.clientWidth,
        lines: new Set([...range.getClientRects()].map(q => Math.round(q.top))).size
      }
    })
  )
  const failures = []
  if (chips.length !== 5) failures.push(`expected 5 chips, found ${chips.length}`)
  const cols = new Set(chips.map(c => c.left)).size
  const rows = new Set(chips.map(c => c.top)).size
  console.log(`capture: totals chips: ${chips.length} chips in ${cols} columns x ${rows} rows`)
  if (cols !== 2 || rows !== 3) failures.push(`chips form ${cols} columns x ${rows} rows, expected 2 x 3`)
  if (chips.length === 5) {
    // Row-major two-column grid: chip i sits in column i % 2 and row floor(i / 2), in DOM order.
    const colLeft = [chips[0].left, chips[1].left]
    const rowTop = [chips[0].top, chips[2].top, chips[4].top]
    const ordered = colLeft[0] < colLeft[1] && rowTop[0] < rowTop[1] && rowTop[1] < rowTop[2]
    chips.forEach((c, i) => {
      const [col, row] = [i % 2, Math.floor(i / 2)]
      if (!ordered || c.left !== colLeft[col] || c.top !== rowTop[row])
        failures.push(
          `chip ${i + 1} "${c.text}" at (${c.left}, ${c.top}) is not in row ${row + 1}, ${col === 0 ? 'left' : 'right'} column of the row-major grid`
        )
    })
  }
  for (let i = 0; i < chips.length; i++)
    for (let j = i + 1; j < chips.length; j++) {
      const [a, b] = [chips[i].rect, chips[j].rect]
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
        failures.push(`chips ${i + 1} "${chips[i].text}" and ${j + 1} "${chips[j].text}" overlap`)
    }
  for (const c of chips) {
    if (!c.nowrap || c.overflow || c.lines !== 1 || c.height > c.oneLine + 0.5)
      failures.push(
        `chip "${c.text}" is not one line (nowrap ${c.nowrap}, overflow ${c.overflow}, ${c.lines} line boxes, height ${c.height} of ${c.oneLine} px)`
      )
  }
  return failures
}

/** The 390 px Needs-you and In-flight sections of the mobile scenario, ops expanded in In flight. Returns the
 * console errors seen, plus (for the working bundle, `suffix` "after") any tap target under 44 x 44 px or below 0.9
 * effective opacity and any totals-chip layout failure (not in the two-column row-major grid, overlapping, or a chip
 * that wraps). */
async function captureMobile(browser, origin, suffix) {
  const { page, errors, close } = await openHarness(browser, origin, {
    scenario: 'mobile',
    theme: 'dark',
    w: 'mobile',
    clock: CLOCK.morning
  })
  try {
    if (suffix === 'after') {
      for (const f of await measureTapTargets(page)) errors.push(`tap target: ${f}`)
      for (const f of await measureChips(page)) errors.push(`totals chips: ${f}`)
    }
    const sections = page.locator('.pane section')
    await sections.nth(1).locator('[data-mc-row] > [role="button"]').filter({ hasText: /^ops/ }).click()
    await page.mouse.move(0, 0)
    await growToContent(page)
    for (const [i, name] of [
      [0, 'needs-you'],
      [1, 'in-flight']
    ]) {
      const file = join(MOBILE, `${name}-${suffix}.png`)
      await sections.nth(i).screenshot({ path: file, animations: 'disabled' })
      console.log(`capture: wrote ${file}`)
    }
  } finally {
    await close()
  }
  return errors
}

/** The blocked dead-man's-switch decision of the mobile fixture and the status text its main action shows. */
const SENT_DECISION = 't_9f2c1a77'
const SENT_TEXT = 'Arm it · ops will resume'

/**
 * Clicks the phone main action ("Arm it") of the blocked decision with a real browser click, on a fresh page so no
 * screenshot is affected: the click must not toggle the row (its head stays aria-expanded="false") and the status text
 * must appear in the row. Returns the console errors seen plus the failures.
 */
async function checkPhoneDecisionClick(browser, origin) {
  const { page, errors, close } = await openHarness(browser, origin, {
    scenario: 'mobile',
    theme: 'dark',
    w: 'mobile',
    clock: CLOCK.morning
  })
  try {
    const row = page.locator('[data-mc-row]').filter({ hasText: SENT_DECISION }).first()
    const head = row.locator(':scope > [role="button"][aria-expanded]')
    if ((await head.count()) !== 1)
      return [...errors, `${SENT_DECISION}: row head (role=button, aria-expanded) not found`]
    const before = await head.getAttribute('aria-expanded')
    if (before !== 'false') errors.push(`${SENT_DECISION}: row head starts aria-expanded="${before}", expected "false"`)
    await row.locator('[data-mc-phone-actions]').getByRole('button', { name: 'Arm it', exact: true }).click()
    try {
      await row.getByText(SENT_TEXT, { exact: true }).waitFor({ state: 'visible', timeout: 5000 })
    } catch {
      errors.push(`${SENT_DECISION}: status text "${SENT_TEXT}" did not appear after clicking Arm it`)
    }
    const after = await head.getAttribute('aria-expanded')
    if (after !== 'false') errors.push(`${SENT_DECISION}: clicking Arm it toggled the row (aria-expanded="${after}")`)
    if (errors.length === 0) console.log(`capture: phone Arm it click showed "${SENT_TEXT}", row stayed collapsed`)
  } finally {
    await close()
  }
  return errors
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
  mkdirSync(MOBILE, { recursive: true })
  const bundle = process.argv.includes('--before') ? baseBundle(baseRev()) : null
  // Each resource is released even if a later one fails to start or to close, and the base bundle's temp
  // directory is removed whatever happens to the harnesses and the browser.
  let before = null
  let harness
  let browser
  let failed = false
  try {
    if (bundle !== null) before = await startHarness(bundle.file)
    harness = await startHarness()
    browser = await launch()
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
    for (const [origin, suffix] of [
      ...(before === null ? [] : [[before.origin, 'before']]),
      [harness.origin, 'after']
    ]) {
      const errors = await captureMobile(browser, origin, suffix)
      if (errors.length > 0) {
        failed = true
        console.error(`capture: mobile (${suffix}) failed:\n  ${errors.join('\n  ')}`)
      }
    }
    const clickErrors = await checkPhoneDecisionClick(browser, harness.origin)
    if (clickErrors.length > 0) {
      failed = true
      console.error(`capture: phone decision click failed:\n  ${clickErrors.join('\n  ')}`)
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
      await browser?.close()
    } finally {
      try {
        harness?.stop()
        before?.stop()
      } finally {
        bundle?.cleanup()
      }
    }
  }
  if (failed) process.exit(1)
}

await main()
