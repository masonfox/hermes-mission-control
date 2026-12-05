// Phone-sheet action captures (phone-sheets change, "Phone sheet actions are pinned, full-width and touch-sized").
// Renders the `actions` harness scenario and, at 390 px (plus 360 / 430 px and landscape for the longest case),
// screenshots each sheet and measures: the pinned area's position, that the body is whole, every button's size and the
// left / right margins, the disabled look. These are harness captures (scripts/harness, fake host), not a device.
// Run: `npm run build && node scripts/visual/phone-actions.mjs [--out <dir>]`; default docs/visual-checks/phone-sheets.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CLOCK, launch, openHarness, ROOT, startHarness } from './browser.mjs'

const argv = process.argv
const oi = argv.indexOf('--out')
const OUT = resolve(oi >= 0 ? argv[oi + 1] : join(ROOT, 'docs', 'visual-checks', 'phone-sheets'))
mkdirSync(OUT, { recursive: true })

const harness = await startHarness()
const browser = await launch()
const problems = []
const report = []

/** In the page: the sheet's measurements. */
function measure() {
  const dlg = document.querySelector('[data-mc-sheet] [role=dialog]')
  const dr = dlg.getBoundingClientRect()
  const body = dlg.querySelector('[data-mc-vbody]')
  const pinned = dlg.querySelector('[data-mc-sheet-actions]')
  const foot = dlg.querySelector('footer')
  const box = el => {
    const r = el.getBoundingClientRect()
    return {
      x: Math.round(r.left - dr.left),
      right: Math.round(dr.right - r.right),
      w: Math.round(r.width),
      h: Math.round(r.height)
    }
  }
  const buttons = [...(pinned?.querySelectorAll('button') ?? []), ...foot.querySelectorAll('button')].map(b => ({
    label: b.textContent.trim().slice(0, 40),
    disabled: b.disabled,
    ...box(b)
  }))
  return {
    dialog: { w: Math.round(dr.width), h: Math.round(dr.height) },
    bodyScrolls: body.scrollHeight > body.clientHeight + 1,
    bodyClamped: [...body.querySelectorAll('div')].some(d => getComputedStyle(d).webkitLineClamp === '2'),
    pinnedBottom: pinned ? Math.round(dr.bottom - pinned.getBoundingClientRect().bottom) : null,
    pinnedHeight: pinned ? Math.round(pinned.getBoundingClientRect().height) : null,
    textarea: body.querySelector('textarea') ? box(body.querySelector('textarea')) : null,
    buttons
  }
}

async function open(w, title, opts = {}) {
  const v = await openHarness(browser, harness.origin, { scenario: 'actions', theme: 'dark', w, clock: CLOCK.morning })
  const { page } = v
  await page.waitForSelector('[data-mc-popup]', { timeout: 15000 })
  if (opts.height) await page.setViewportSize({ width: opts.width, height: opts.height })
  else await page.setViewportSize({ width: 600, height: 900 })
  await page.locator('[data-mc-popup]', { hasText: title }).first().click()
  await page.locator('[data-mc-sheet] [role=dialog]').waitFor({ timeout: 8000 })
  await page.waitForTimeout(300)
  return v
}

async function capture(name, w, title, act) {
  const v = await open(w, title)
  try {
    if (act) await act(v.page)
    await v.page.waitForTimeout(150)
    await v.page.locator('.pane').screenshot({ path: join(OUT, `${name}.png`), animations: 'disabled' })
    const m = await v.page.evaluate(measure)
    report.push({ name, w, title, ...m })
    const small = m.buttons.filter(b => b.h < 44 || b.w < 44)
    if (small.length) problems.push(`${name}: targets under 44px: ${JSON.stringify(small)}`)
    if (m.pinnedBottom === null) problems.push(`${name}: no pinned action area`)
    if (v.errors.length) problems.push(`${name}: console errors ${v.errors.join(' | ')}`)
  } finally {
    await v.close()
  }
}

const type = text => async page => {
  const ta = page.locator('[data-mc-sheet] textarea')
  await ta.click()
  await ta.fill(text)
}
const scrollBody = async page => {
  await page.locator('[data-mc-sheet] [data-mc-vbody]').evaluate(el => {
    el.scrollTop = el.scrollHeight
  })
}
const LONG_REPLY = 'Go with the plan, but keep the old dump for two more weeks. '.repeat(8)

try {
  // 390 px: the screenshot's shape (blocked Decision with a recommendation), reply empty and filled.
  await capture('a01-decision-blocked-empty-390', 'mobile', 'Arm the dead-man')
  await capture(
    'a02-decision-blocked-filled-390',
    'mobile',
    'Arm the dead-man',
    type('Arm it, but test the alert first.')
  )
  await capture('a03-decision-4-options-390', 'mobile', 'Pick the Honcho backup strategy')
  await capture('a04-approval-390', 'mobile', 'Rotate backup keys')
  await capture('a05-review-390', 'mobile', 'Re-check the hand-picked')
  await capture('a06-failed-390', 'mobile', 'BookOrbit Book Dock Triage')
  await capture('a07-long-body-390', 'mobile', 'Decide how to land')
  await capture('a08-long-body-scrolled-390', 'mobile', 'Decide how to land', scrollBody)
  await capture('a09-long-body-reply-grown-390', 'mobile', 'Decide how to land', type(LONG_REPLY))
  // 360 and 430 px, then landscape, for the longest case.
  await capture('b01-long-body-360', 'm360', 'Decide how to land')
  await capture('b02-4-options-360', 'm360', 'Pick the Honcho backup strategy')
  await capture('b03-long-body-430', 'm430', 'Decide how to land')
  await capture('b04-4-options-430', 'm430', 'Pick the Honcho backup strategy')
  {
    const v = await open('l844', 'Decide how to land', { width: 844 + 210, height: 390 })
    await v.page.waitForTimeout(150)
    await v.page.locator('.pane').screenshot({ path: join(OUT, 'c01-long-body-landscape.png'), animations: 'disabled' })
    report.push({ name: 'c01-long-body-landscape', ...(await v.page.evaluate(measure)) })
    await v.page.locator('[data-mc-sheet] [role=dialog]').evaluate(el => {
      el.scrollTop = el.scrollHeight
    })
    await v.page.waitForTimeout(150)
    await v.page
      .locator('.pane')
      .screenshot({ path: join(OUT, 'c02-long-body-landscape-scrolled.png'), animations: 'disabled' })
    await v.close()
  }
} finally {
  await browser.close()
  harness.stop()
}
writeFileSync(join(OUT, 'phone-actions-report.json'), `${JSON.stringify(report, null, 2)}\n`)
for (const r of report) {
  console.log(
    `${r.name}: pinnedBottom=${r.pinnedBottom} pinnedH=${r.pinnedHeight} bodyScrolls=${r.bodyScrolls} clamped=${r.bodyClamped} buttons=${r.buttons.length} minH=${Math.min(...r.buttons.map(b => b.h))}`
  )
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('phone-actions: OK')
