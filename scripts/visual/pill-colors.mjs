// Needs-you type pill captures and contrast (phone-sheets change, "Type pills are color-coded by kind"). Renders the
// `pills` harness scenario (all five kinds) in the dark and light harness themes at 390 px and desktop width, writes
// harness screenshots (scripts/harness, fake host: not a device), and measures each pill's label against its own
// tinted background (the tint composited over the surface behind it). Pass: >= 4.5:1 (WCAG 1.4.3). Exits 1 on a miss.
// Run: `npm run build && node scripts/visual/pill-colors.mjs [--out <dir>]`; default docs/visual-checks/phone-sheets.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CLOCK, growToContent, launch, openHarness, ROOT, startHarness } from './browser.mjs'

const argv = process.argv
const oi = argv.indexOf('--out')
const OUT = resolve(oi >= 0 ? argv[oi + 1] : join(ROOT, 'docs', 'visual-checks', 'phone-sheets'))
mkdirSync(OUT, { recursive: true })
// WCAG 2.x contrast (same maths as contrast.mjs, which runs its own checks on import).
const chan = c => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
const lum = ([r, g, b]) => 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b)
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const over = (top, bottom) => bottom.map((c, i) => top[i] * top[3] + c * (1 - top[3]))
const LABELS = ['Decision', 'Approval', 'Clarify', 'Review', 'Failed']

/** In the page: each pill's label color and fill as sRGB [r,g,b,a], and the opaque surface behind it. */
function readPills(labels) {
  const px = css => {
    const c = document.createElement('canvas')
    c.width = c.height = 1
    const g = c.getContext('2d', { willReadFrequently: true })
    g.fillStyle = css
    g.fillRect(0, 0, 1, 1)
    const d = g.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2], d[3] / 255]
  }
  const surface = el => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const bg = px(getComputedStyle(n).backgroundColor)
      if (bg[3] === 1) return bg.slice(0, 3)
    }
    return px(getComputedStyle(document.body).backgroundColor).slice(0, 3)
  }
  return [...document.querySelectorAll('span')]
    .filter(e => labels.includes(e.textContent) && getComputedStyle(e).borderRadius === '4px')
    .map(e => {
      const cs = getComputedStyle(e)
      return { label: e.textContent, text: px(cs.color), fill: px(cs.backgroundColor), surface: surface(e) }
    })
}

const harness = await startHarness()
const browser = await launch()
const rows = []
const problems = []
try {
  for (const theme of ['dark', 'light']) {
    for (const w of ['mobile', 'desktop']) {
      const v = await openHarness(browser, harness.origin, { scenario: 'pills', theme, w, clock: CLOCK.morning })
      const { page } = v
      await page.waitForSelector('[data-mc-popup], [data-mc-row]', { timeout: 15000 })
      await growToContent(page)
      const pills = await page.evaluate(readPills, LABELS)
      const seen = new Set(pills.map(p => p.label))
      for (const l of LABELS) if (!seen.has(l)) problems.push(`${theme}/${w}: no ${l} pill on screen`)
      for (const p of pills) {
        const bg = over(p.fill, p.surface)
        const fg = over(p.text, bg)
        rows.push({ theme, w, label: p.label, ratio: contrast(fg, bg) })
      }
      await page.locator('.pane').screenshot({ path: join(OUT, `06-pills-${w}-${theme}.png`), animations: 'disabled' })
      if (w === 'mobile' && theme === 'dark') {
        // The sheet header and a Snoozed row carry the same pills.
        await page.setViewportSize({ width: 600, height: 900 })
        await page
          .locator('[data-mc-popup]', { hasText: 'Approval' })
          .first()
          .click({ trial: true })
          .catch(() => {})
        const open = page.locator('[data-mc-row], [role=button]', { hasText: 'Approval' }).first()
        await open.click()
        await page.locator('[data-mc-sheet] [role=dialog]').waitFor({ timeout: 8000 })
        await page.waitForTimeout(300)
        await page.locator('.pane').screenshot({ path: join(OUT, `07-pills-sheet-header-${w}-${theme}.png`) })
        await page.keyboard.press('Escape')
        await page.locator('[data-mc-sheet]').waitFor({ state: 'detached', timeout: 5000 })
        await page.getByRole('button', { name: /^Show snoozed/ }).click()
        await page.waitForTimeout(200)
        await growToContent(page)
        await page.locator('[data-mc-snoozed-row]').first().scrollIntoViewIfNeeded()
        await page.locator('.pane').screenshot({ path: join(OUT, `08-pills-snoozed-${w}-${theme}.png`) })
      }
      if (v.errors.length > 0) problems.push(`${theme}/${w}: console errors: ${v.errors.join(' | ')}`)
      await v.close()
    }
  }
} finally {
  await browser.close()
  harness.stop()
}
console.log('theme  width    pill      ratio')
for (const r of rows) console.log(`${r.theme.padEnd(6)} ${r.w.padEnd(8)} ${r.label.padEnd(9)} ${r.ratio.toFixed(2)}`)
for (const r of rows) if (r.ratio < 4.5) problems.push(`${r.theme}/${r.w} ${r.label}: ${r.ratio.toFixed(2)} < 4.5`)
if (problems.length > 0) {
  console.error(`PROBLEMS:\n${problems.join('\n')}`)
  process.exit(1)
}
console.log('OK: every pill label >= 4.5:1 on its tint; all five kinds on screen')
