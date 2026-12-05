// Phone-sheets harness captures (phone-sheets change): renders the `sheets` harness scenario at 390 px and screenshots
// the list (age tint, urgency order, quiet idle line), the Needs-you sheet, Previous / Next stepping, and the In-flight
// sheet. These are harness captures (scripts/harness, fake host), not a device.
// Run: `npm run build && node scripts/visual/phone-sheets.mjs [--out <dir>]`; default docs/visual-checks/phone-sheets.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CLOCK, growToContent, launch, openHarness, ROOT, startHarness } from './browser.mjs'

const argv = process.argv
const i = argv.indexOf('--out')
const OUT = resolve(i >= 0 ? argv[i + 1] : join(ROOT, 'docs', 'visual-checks', 'phone-sheets'))
mkdirSync(OUT, { recursive: true })

const harness = await startHarness()
const browser = await launch()
const problems = []
try {
  const v = await openHarness(browser, harness.origin, {
    scenario: 'sheets',
    theme: 'dark',
    w: 'mobile',
    clock: CLOCK.morning
  })
  const { page } = v
  await page.waitForSelector('[data-mc-popup]', { timeout: 15000 })
  const pane = page.locator('.pane')
  const shot = async name => pane.screenshot({ path: join(OUT, name), animations: 'disabled' })
  const position = async () => (await page.locator('[data-mc-sheet] footer [aria-live]').innerText()).trim()

  // 1. The list: age tint (amber past 24 h), "oldest" in the header, urgency order, the quiet idle line.
  await growToContent(page)
  await shot('01-list-age-urgency.png')
  const header = await page.locator('section', { hasText: 'Needs you' }).first().innerText()
  console.log('needs-you header:', header.split('\n').slice(0, 2).join(' | '))
  const botOrder = await page.evaluate(() =>
    [...document.querySelectorAll('[data-mc-popup], [data-mc-quiet]')]
      .map(el => /^(default|ops|dev|librarian|gruvbox-shots)/.exec(el.textContent.trim())?.[1])
      .filter(Boolean)
  )
  console.log('in-flight order:', botOrder.join(' > '))
  await page.setViewportSize({ width: 600, height: 900 })

  // 2. Needs-you sheet.
  await page.locator('[data-mc-popup]', { hasText: 'Arm the dead-man' }).first().click()
  await page.locator('[data-mc-sheet] [role=dialog]').waitFor({ timeout: 8000 })
  await page.waitForTimeout(300)
  await shot('02-needs-you-sheet.png')
  const pos1 = await position()
  // 3. Previous / Next stepping.
  await page.getByRole('button', { name: 'Next' }).click()
  await page.waitForTimeout(200)
  const pos2 = await position()
  await shot('03-needs-you-next.png')
  await page.getByRole('button', { name: 'Previous' }).click()
  await page.waitForTimeout(200)
  const pos3 = await position()
  console.log('needs-you stepping:', pos1, '->', pos2, '->', pos3)
  if (pos1 !== pos3 || pos1 === pos2) problems.push(`stepping did not move and return: ${pos1} ${pos2} ${pos3}`)
  // Esc closes.
  await page.keyboard.press('Escape')
  await page.locator('[data-mc-sheet]').waitFor({ state: 'detached', timeout: 5000 })

  // 4. In-flight sheet.
  // Tap the bot's name (the row's centre can sit on its "waiting on you" link, which filters instead).
  await page.locator('[data-mc-popup]', { hasText: 'Migrate Honcho' }).first().getByText('ops', { exact: true }).click()
  await page.locator('[data-mc-sheet] [role=dialog]').waitFor({ timeout: 8000 })
  await page.waitForTimeout(300)
  await shot('04-in-flight-sheet.png')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.waitForTimeout(200)
  await shot('05-in-flight-next.png')
  console.log('in-flight stepping:', await position())
  await page.getByRole('button', { name: 'Close' }).click()
  await page.locator('[data-mc-sheet]').waitFor({ state: 'detached', timeout: 5000 })
  if (v.errors.length > 0) problems.push(`console errors: ${v.errors.join(' | ')}`)
  await v.close()
} finally {
  await browser.close()
  harness.stop()
}
if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('captures in', OUT)
