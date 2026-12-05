// Phone polish check (mobile-polish): the QA follow-up items measured in the harness at 360 / 390 / 430 px and in
// landscape (844 x 390). For each state it runs the QA audit (scripts/visual/qa-audit.js: tap targets under 44 px,
// clipped text, overlaps, contrast), screenshots the pane, and records the numbers the PR quotes.
// Run: `npm run build && node scripts/visual/mobile-polish.mjs [--out <dir>] [--base <rev>] [--no-assert]`.
//   --base <rev>  render the bundle committed at <rev> (the "before" run); --no-assert prints without failing.
// States per width: list, expanded card, kebab menu (item heights), snooze menu (item heights), long recommendation
// (no ellipsis, no clipped text), snoozed view (reachable from the chip). Landscape: report viewer with the reply
// box open (header / body / footer heights).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { baseBundle, launch, openHarness, ROOT, startHarness } from './browser.mjs'

const argv = process.argv
const arg = name => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : null
}
const OUT = resolve(arg('--out') ?? join(ROOT, 'docs', 'visual-checks', 'mobile-polish', 'after'))
const REV = arg('--base')
const ASSERT = !argv.includes('--no-assert')
mkdirSync(OUT, { recursive: true })
const AUDIT = readFileSync(join(ROOT, 'scripts', 'visual', 'qa-audit.js'), 'utf8')
const CLOCK = new Date(2026, 11, 4, 11, 30, 0)
const WIDTHS = { m360: 360, mobile: 390, m430: 430 }

const results = {}
const failures = []
const fail = (k, msg) => failures.push(`${k}: ${msg}`)

const base = REV ? baseBundle(REV) : null
const harness = await startHarness(base?.file ?? null)
const browser = await launch()

const audit = async page => JSON.parse(await page.evaluate(AUDIT))
const shot = (page, name) => page.locator('.pane').screenshot({ path: join(OUT, name), animations: 'disabled' })
/** Heights of every dropdown item currently open. */
const menuItems = page =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role=menuitem]')].map(e => {
      const r = e.getBoundingClientRect()
      return { text: (e.textContent ?? '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) }
    })
  )
const settle = page => page.waitForTimeout(250)

try {
  for (const [mode, px] of Object.entries(WIDTHS)) {
    const r = {}
    results[`${px}`] = r
    const open = async (scenario, extra = {}) =>
      openHarness(browser, harness.origin, { scenario, theme: 'dark', w: mode, clock: CLOCK, extra })

    // 1. List
    let v = await open('mobile')
    let { page } = v
    let a = await audit(page)
    r.list = { counts: a.counts, small: a.small.map(s => `${s.el} ${s.w}x${s.h}`) }
    r.hintFooter = await page.evaluate(() =>
      [...document.querySelectorAll('footer')].some(f => /move/.test(f.textContent ?? ''))
    )
    await shot(page, `list-${px}.png`)

    // 2. Expanded card
    await page
      .getByText(/Arm the dead/)
      .first()
      .click()
    await settle(page)
    a = await audit(page)
    r.expanded = { counts: a.counts, small: a.small.map(s => `${s.el} ${s.w}x${s.h}`) }
    r.expandedArmItCount = await page.evaluate(
      () =>
        [...document.querySelectorAll('.pane *')].filter(
          e =>
            e.children.length === 0 &&
            (e.textContent ?? '')
              .trim()
              .replace(/\.$/, '')
              .replace(/^Rec: /, '') === 'Arm it'
        ).length
    )
    r.expandedEmptyActionRow = await page.evaluate(
      () =>
        document.querySelectorAll(
          '[data-mc-row] [aria-expanded=true] ~ [data-mc-phone-actions], [aria-expanded=true] [data-mc-phone-actions]'
        ).length
    )
    await shot(page, `expanded-${px}.png`)

    // 3. Snooze menu (expanded card)
    await page
      .getByRole('button', { name: /Snooze/ })
      .first()
      .click()
    await settle(page)
    r.snoozeMenu = await menuItems(page)
    await shot(page, `snooze-open-${px}.png`)
    await v.close()

    // 4. Kebab menu on the collapsed first card
    v = await open('mobile')
    page = v.page
    await page.locator('button[aria-label="More actions"]').first().click()
    await settle(page)
    r.kebabMenu = await menuItems(page)
    const mrect = await page.evaluate(() => {
      const m = document.querySelector('[role=menu]')?.getBoundingClientRect()
      return m ? { top: Math.round(m.top), bottom: Math.round(m.bottom) } : null
    })
    r.kebabRect = mrect
    await shot(page, `kebab-${px}.png`)
    await v.close()

    // 5. Long recommendation: no ellipsis anywhere in the buttons or meta line
    v = await open('long-rec')
    page = v.page
    r.longRecCollapsed = await page.evaluate(() => {
      const t = [...document.querySelectorAll('.pane button, .pane [data-mc-row] div')]
        .filter(e => e.children.length === 0 && /…$/.test((e.textContent ?? '').trim()))
        .map(e => (e.textContent ?? '').trim().slice(0, 120))
      return t
    })
    a = await audit(page)
    r.longRecClipped = a.clipped.map(c => c.el)
    await shot(page, `long-rec-${px}.png`)
    await page
      .getByText(/Pick the retention policy/)
      .first()
      .click()
    await settle(page)
    r.longRecExpanded = await page.evaluate(() =>
      [...document.querySelectorAll('.pane button')]
        .filter(e => /…$/.test((e.textContent ?? '').trim()))
        .map(e => (e.textContent ?? '').trim().slice(0, 120))
    )
    await shot(page, `long-rec-expanded-${px}.png`)
    await v.close()

    // 6. Snoozed chip -> Snoozed view
    v = await open('mobile')
    page = v.page
    const chip = page.locator('[data-mc-chip-action]').first()
    r.snoozedChipIsButton = (await chip.count()) > 0
    if (r.snoozedChipIsButton) {
      await chip.click()
      await settle(page)
      r.snoozedRows = await page.locator('[data-mc-snoozed-row]').count()
      await shot(page, `snoozed-view-${px}.png`)
    }
    await v.close()
  }

  // Landscape: report viewer, reply box open
  const v = await openHarness(browser, harness.origin, {
    scenario: 'reports',
    theme: 'dark',
    w: 'l844',
    clock: CLOCK
  })
  const { page } = v
  await page.setViewportSize({ width: 844 + 210, height: 390 + 38 })
  await page.waitForSelector('[data-mc-popup]', { timeout: 15000 })
  await page.locator('[data-mc-popup]', { hasText: 'Daily Executive Briefing' }).first().click()
  await page.locator('[role=dialog]').waitFor({ timeout: 8000 })
  await page
    .getByRole('button', { name: /Continue with/ })
    .first()
    .click()
  await settle(page)
  const L = await page.evaluate(() => {
    const dlg = document.querySelector('[role=dialog]')
    const head = dlg.firstElementChild.getBoundingClientRect()
    const body = document.querySelector('[data-mc-vbody]').getBoundingClientRect()
    const foot = dlg.querySelector('footer')
    const fr = foot.getBoundingClientRect()
    const pane = document.querySelector('.pane').getBoundingClientRect()
    // What the reader sees at once with the reply box open: the dialog's height minus whatever is pinned over it
    // (the header always; the footer only when it is pinned, i.e. outside the scrolling column).
    const footPinned =
      !dlg.contains(foot) ||
      getComputedStyle(foot).position === 'sticky' ||
      getComputedStyle(foot).position === 'fixed' ||
      getComputedStyle(dlg).overflowY === 'hidden'
    const pinned = head.height + (footPinned ? fr.height : 0)
    return {
      pane: Math.round(pane.height),
      header: Math.round(head.height),
      body: Math.round(body.height),
      footer: Math.round(fr.height),
      footerPinned: footPinned,
      readable: Math.round(dlg.clientHeight - pinned)
    }
  })
  results.landscape = L
  await shot(page, 'landscape-composer-844x390.png')
  const la = await audit(page)
  results.landscape.small = la.small.map(s => `${s.el} ${s.w}x${s.h}`)
  await v.close()
} finally {
  await browser.close()
  harness.stop()
  base?.cleanup()
}

writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))

// Assertions (the "after" run)
for (const px of Object.values(WIDTHS)) {
  const r = results[px]
  if (r.list.counts.small !== 0) fail(`${px} list`, `${r.list.counts.small} small targets: ${r.list.small.join('; ')}`)
  if (r.expanded.counts.small !== 0)
    fail(`${px} expanded`, `${r.expanded.counts.small} small: ${r.expanded.small.join('; ')}`)
  if (r.hintFooter) fail(`${px}`, 'keyboard hint footer is shown on a phone')
  if (r.expandedEmptyActionRow !== 0) fail(`${px}`, 'empty phone action row while expanded')
  if (r.expandedArmItCount > 1) fail(`${px}`, `"Arm it" appears ${r.expandedArmItCount} times in the expanded card`)
  for (const m of [...r.kebabMenu, ...r.snoozeMenu]) if (m.h < 44) fail(`${px}`, `menu item "${m.text}" is ${m.h}px`)
  // The parser itself caps an option label at 60 characters (ask-block.ts); anything shorter must show whole.
  const cut = [...r.longRecCollapsed, ...r.longRecExpanded].filter(t => t.length < 60)
  if (cut.length) fail(`${px} long-rec`, `ellipsis under the parser cap: ${cut.join(' | ')}`)
  if (r.snoozedRows !== 1) fail(`${px}`, `snoozed chip did not open one snoozed row (${r.snoozedRows})`)
}
if (results.landscape.footerPinned) fail('landscape', 'the reply box is pinned over the report')
if (results.landscape.readable < 200)
  fail('landscape', `only ${results.landscape.readable}px of the report stays readable with the reply box open`)
if (ASSERT && failures.length) {
  console.error(`\nFAIL:\n${failures.join('\n')}`)
  process.exit(1)
}
if (!ASSERT && failures.length) console.log(`\n(not asserting) would fail:\n${failures.join('\n')}`)
