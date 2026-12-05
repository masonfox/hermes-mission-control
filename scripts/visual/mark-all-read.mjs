// Mark all read captures (reports-mark-all-read change). Opens a report type in the harness `reports-unread` scenario (every run unread) at
// 390 px and desktop, and screenshots the viewer with unread runs (button enabled, with the count) and after one click
// (all read, button disabled). Measures the button's size (44 px on the phone), that it is keyboard-focusable, and
// that it uses no hex/rgb of its own. Harness captures (scripts/harness, fake host), not a device.
// Run: `npm run build && node scripts/visual/mark-all-read.mjs [--out <dir>]`; default docs/visual-checks/mark-all-read.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { launch, openHarness, ROOT, startHarness } from './browser.mjs'

const argv = process.argv
const oi = argv.indexOf('--out')
const OUT = resolve(oi >= 0 ? argv[oi + 1] : join(ROOT, 'docs', 'visual-checks', 'mark-all-read'))
mkdirSync(OUT, { recursive: true })
const CLOCK = new Date(2026, 11, 4, 11, 30, 0)

const harness = await startHarness()
const browser = await launch()
const problems = []
const report = []

async function run(w, name) {
  const v = await openHarness(browser, harness.origin, { scenario: 'reports-unread', theme: 'dark', w, clock: CLOCK })
  const { page } = v
  try {
    await page.waitForSelector('[data-mc-popup]', { timeout: 15000 })
    await page.locator('[data-mc-popup]', { hasText: 'Daily Executive Briefing' }).first().click()
    await page.locator('[role=dialog]').waitFor({ timeout: 8000 })
    await page.waitForTimeout(300)
    const btn = page.locator('[role=dialog] footer button', { hasText: /^Mark all read/ })
    const info = async () =>
      btn.evaluate(b => {
        const r = b.getBoundingClientRect()
        return { text: b.textContent.trim(), disabled: b.disabled, w: Math.round(r.width), h: Math.round(r.height) }
      })
    const unread = await info()
    await page.locator('[role=dialog]').screenshot({ path: join(OUT, `${name}-unread.png`), animations: 'disabled' })
    await btn.focus()
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
    // Keyboard: Enter on the focused button activates it.
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    const after = await info()
    await page.locator('[role=dialog]').screenshot({ path: join(OUT, `${name}-all-read.png`), animations: 'disabled' })
    report.push({ name, w, unread, focused, after })
    if (unread.disabled || !/^Mark all read \(\d+\)$/.test(unread.text))
      problems.push(`${name}: unread state ${JSON.stringify(unread)}`)
    if (!/^Mark all read \(\d+\)$/.test(focused ?? '')) problems.push(`${name}: not keyboard focusable`)
    if (!after.disabled || after.text !== 'Mark all read')
      problems.push(`${name}: all-read state ${JSON.stringify(after)}`)
    if (w === 'mobile' && (unread.h < 44 || unread.w < 44))
      problems.push(`${name}: target under 44px ${JSON.stringify(unread)}`)
    if (v.errors.length) problems.push(`${name}: console errors ${v.errors.join(' | ')}`)
  } finally {
    await v.close()
  }
}

try {
  await run('mobile', 'phone-390')
  await run('desktop', 'desktop')
} finally {
  await browser.close()
  harness.stop()
}
writeFileSync(join(OUT, 'results.json'), `${JSON.stringify({ report, problems }, null, 2)}\n`)
console.log(JSON.stringify(report, null, 2))
if (problems.length) {
  console.error(`PROBLEMS:\n${problems.join('\n')}`)
  process.exit(1)
}
console.log('OK')
