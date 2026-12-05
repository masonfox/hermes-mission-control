// biome-ignore-all lint/performance/useDomNodeTextContent: the checks compare the rendered (laid-out) text, which is innerText.
// Reports viewer check (reports-modal): drives the real desktop/plugin.js in the harness (scenarios `reports`,
// `reports-running`, `reports-many`, `reports-empty`) and asserts the DOM-level acceptance criteria of
// docs/design/reports-modal/SPEC.md section 7, then writes the screenshots to docs/visual-checks/reports/ and a
// per-criterion result table to docs/visual-checks/reports/results.json. Offline, uses desktop/plugin.js.
// AC27 (reload on the host router) is proved separately: docs/design/reports-modal/ac27-proof/.
// Run: `npm run build && node scripts/visual/reports.mjs` (needs a Chromium; see browser.mjs).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, openHarness, ROOT, shootPane, startHarness } from './browser.mjs'

const OUT = join(ROOT, 'docs', 'visual-checks', 'reports')
mkdirSync(OUT, { recursive: true })
const CLOCK = new Date(2026, 11, 4, 11, 30, 0)
const BRIEF = 'fb33ded40c55'
const RUN_RE = /^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} (AM|PM)$/

const results = new Map()
/** Records one assertion under an acceptance criterion (all of its assertions must hold). */
function ac(id, ok, note) {
  const r = results.get(id) ?? { ok: true, notes: [] }
  r.ok = r.ok && Boolean(ok)
  if (!ok) r.notes.push(note)
  results.set(id, r)
}
const consoleErrors = []

async function open(browser, origin, w, scenario = 'reports', extra = {}, theme = 'dark') {
  const v = await openHarness(browser, origin, { scenario, theme, w, clock: CLOCK, extra })
  v.infos = []
  v.page.on('console', m => {
    if (m.type() === 'info') v.infos.push(m.text())
  })
  v.label = `${scenario}/${w}/${theme}${Object.keys(extra).length ? `/${JSON.stringify(extra)}` : ''}`
  await v.page.waitForSelector('[data-mc-popup], text=No reports', { timeout: 15000 }).catch(() => undefined)
  return v
}
async function done(v) {
  for (const e of v.errors) consoleErrors.push(`${v.label}: ${e}`)
  await v.close()
}

const dialog = page => page.locator('[role=dialog]')
const rowOf = (page, title) => page.locator('[data-mc-popup]', { hasText: title }).first()
async function openRow(page, title) {
  await rowOf(page, title).click()
  await dialog(page).waitFor({ timeout: 8000 })
  await page.waitForTimeout(250)
}
const railRuns = page =>
  page.$$eval('aside[data-mc-rail] [data-mc-run]', els =>
    els.map(e => ({
      text: e.children[1]?.textContent ?? '',
      label: e.getAttribute('aria-label'),
      current: e.getAttribute('aria-current'),
      weight: getComputedStyle(e).fontWeight,
      dot: !!e.querySelector('[role=img]')
    }))
  )
const meta = page => page.locator('#mc-viewer-meta').innerText()
const shot = (page, name) => page.locator('.pane').screenshot({ path: join(OUT, name), animations: 'disabled' })

async function listChecks(browser, origin, w) {
  const v = await open(browser, origin, w)
  const { page } = v
  const rows = await page.$$eval('[data-mc-popup]', els =>
    els.map(e => {
      const label = e.innerText
      const title = label.split('\n')[0]
      const titleEl = [...e.querySelectorAll('span')].find(s => s.textContent === title)
      const sum = e.querySelector('div[style*="text-overflow"]')
      const cs = sum ? getComputedStyle(sum) : null
      const r = sum?.getBoundingClientRect()
      return {
        label,
        title,
        text: e.innerText,
        dot: !!e.querySelector('[role=img]'),
        weight: titleEl ? getComputedStyle(titleEl).fontWeight : null,
        summary: sum?.textContent ?? '',
        oneLine: !!(cs && cs.whiteSpace === 'nowrap' && cs.textOverflow === 'ellipsis' && r.height < 24),
        expanded: e.getAttribute('aria-expanded'),
        popup: e.getAttribute('aria-haspopup'),
        redDot: [...e.querySelectorAll('*')].some(x =>
          /var\(--ui-red\)|240, 104, 106/.test(getComputedStyle(x).backgroundColor + x.getAttribute('style'))
        )
      }
    })
  )
  ac('AC1', rows.length === 4 && new Set(rows.map(r => r.title)).size === 4, `${w}: rows=${rows.length}`)
  const brief = rows.find(r => r.title === 'Daily Executive Briefing')
  const weekly = rows.find(r => r.title === 'Weekly chief-of-staff review')
  ac(
    'AC2',
    rows.every(
      r =>
        r.title &&
        /\d+ runs?/.test(r.text) &&
        r.summary !== '' &&
        /· (\d{1,2}:\d{2} [AP]M|[A-Z][a-z]{2} )/.test(r.text.replace(/\n/g, ' '))
    ),
    `${w}: row text ${JSON.stringify(rows.map(r => r.text))}`
  )
  ac(
    'AC2',
    brief?.text.includes('13 runs') && weekly?.text.includes('1 run') && !weekly.text.includes('1 runs'),
    `${w}: run count wording`
  )
  ac(
    'AC3',
    rows.every(r => r.dot === (r.weight === '600')),
    `${w}: dot/weight ${JSON.stringify(rows.map(r => [r.title, r.dot, r.weight]))}`
  )
  ac(
    'AC4',
    rows.every(r => !r.redDot && !/Failed/.test(r.text)),
    `${w}: a failure color or pill is present (v1 has none, Q3)`
  )
  ac(
    'AC5',
    JSON.stringify(rows.map(r => r.title)) ===
      JSON.stringify([
        'BookOrbit Book Dock Triage',
        'Daily Executive Briefing',
        'ops infra scout',
        'Weekly chief-of-staff review'
      ]),
    `${w}: order ${JSON.stringify(rows.map(r => r.title))}`
  )
  ac(
    'AC6',
    rows.every(r => r.oneLine && !/[#*]/.test(r.summary)),
    `${w}: summary one line/clean ${JSON.stringify(rows.map(r => [r.oneLine, r.summary]))}`
  )
  ac(
    'AC8',
    rows.every(r => r.expanded === null && r.popup === 'dialog'),
    `${w}: rows must open a dialog, not expand`
  )
  await shootPane(page, join(OUT, `list-${w}.png`))
  const aside = await page
    .locator('section', { hasText: 'REPORTS' })
    .first()
    .innerText()
    .catch(() => '')
  ac(
    'AC2',
    /4 report types/.test(aside) || /4 report types/i.test(await page.locator('main').innerText()),
    `${w}: "4 report types" aside missing`
  )
  await done(v)
}

async function emptyAndLoading(browser, origin) {
  const e = await open(browser, origin, 'desktop', 'reports-empty')
  ac(
    'AC7',
    (await e.page.locator('main').innerText()).includes('No reports') &&
      (await e.page.locator('[data-mc-popup]').count()) === 0,
    'empty state text'
  )
  await shootPane(e.page, join(OUT, 'empty-desktop.png'))
  await done(e)
  // Loading: reads take 5 s, so the page is still on its skeleton when the harness settles.
  const v = await openHarness(browser, origin, {
    scenario: 'reports',
    theme: 'dark',
    w: 'desktop',
    clock: CLOCK,
    extra: { delay: 5000 }
  })
  const skel = await v.page.$$eval('[aria-hidden=true] > [data-mc-row]', els =>
    els.map(e => e.getBoundingClientRect().height)
  )
  await shootPane(v.page, join(OUT, 'loading-list-desktop.png'))
  await v.page.waitForSelector('[data-mc-popup]', { timeout: 15000 })
  await v.page.waitForTimeout(300)
  const real = await v.page.$$eval('[data-mc-popup]', els =>
    els.map(e => e.closest('[data-mc-row]').getBoundingClientRect().height)
  )
  const maxDelta = Math.max(...real.flatMap(h => skel.map(s => Math.abs(s - h))))
  ac('AC7', skel.length === 3 && maxDelta <= 2, `skeleton rows ${JSON.stringify(skel)} vs real ${JSON.stringify(real)}`)
  results.get('AC7').measured = { skeletonRowHeights: skel, realRowHeights: real }
  await done(v)
}

async function viewerChecks(browser, origin, w) {
  const phone = w === 'mobile'
  const v = await open(browser, origin, w)
  const { page } = v
  const paneBox = await page.locator('.pane').boundingBox()
  const scrollerBefore = await page.evaluate(
    () => getComputedStyle(document.querySelector('main').parentElement).overflowY
  )
  // Click opens the latest run in the dialog.
  await openRow(page, 'Daily Executive Briefing')
  const box = await dialog(page).boundingBox()
  const style = await dialog(page).evaluate(el => ({
    radius: getComputedStyle(el).borderTopLeftRadius,
    role: el.getAttribute('role'),
    modal: el.getAttribute('aria-modal'),
    lb: el.getAttribute('aria-labelledby'),
    db: el.getAttribute('aria-describedby')
  }))
  ac('AC8', (await dialog(page).count()) === 1 && (await meta(page)).includes('Fri, Dec 4'), `${w}: opens latest run`)
  ac('AC8', (await page.locator('textarea').count()) === 0, `${w}: no inline reply box left in the list`)
  if (phone) {
    ac(
      'AC12',
      // Full width and full height below the 44 px band the host's fixed titlebar tools occupy (fix-mobile-report-viewer).
      Math.abs(box.width - paneBox.width) <= 1 &&
        Math.abs(box.height - (paneBox.height - 44)) <= 1 &&
        Math.abs(box.y - (paneBox.y + 44)) <= 1 &&
        style.radius === '0px',
      `${w}: full screen ${JSON.stringify([box, paneBox, style.radius])}`
    )
  } else {
    ac('AC12', box.width <= 880.5 && box.height <= 0.88 * 900 + 1, `${w}: dialog ${box.width}x${box.height}`)
  }
  ac(
    'AC28',
    style.role === 'dialog' &&
      style.modal === 'true' &&
      style.lb === 'mc-viewer-title' &&
      style.db === 'mc-viewer-meta',
    `${w}: dialog roles ${JSON.stringify(style)}`
  )
  const focusOnOpen = await page.evaluate(() =>
    document.activeElement?.hasAttribute('data-mc-vbody') ? 'Report text' : document.activeElement?.innerText
  )
  ac('AC11', focusOnOpen === 'Report text', `${w}: focus on open is ${focusOnOpen}`)
  await shot(page, `modal-${w}.png`)

  // Content: briefing renders headings, lists, inline code, the scorecard table; never raw syntax.
  const content = await page.locator('[data-mc-vbody]').evaluate(el => {
    const md = el.querySelector('[data-mc-md]')
    return {
      h1: md.querySelectorAll('h1').length,
      h2: md.querySelectorAll('h2').length,
      li: md.querySelectorAll('li').length,
      code: md.querySelectorAll('code').length,
      table: md.querySelectorAll('table').length,
      raw: /(^|\n)#{1,6} |\*\*|\|---/.test(md.textContent),
      tableRegion: md.querySelector('[data-mc-md-table]')?.getAttribute('role'),
      tableTab: md.querySelector('[data-mc-md-table]')?.tabIndex
    }
  })
  ac(
    'AC19',
    content.h1 === 1 && content.h2 >= 8 && content.li > 10 && content.code > 3 && content.table === 1 && !content.raw,
    `${w}: ${JSON.stringify(content)}`
  )
  ac('AC28', content.tableRegion === 'region' && content.tableTab === 0, `${w}: table region`)
  // Rail (desktop) / Runs sheet (phone): every run, newest first, weekday + date + time, aria-current.
  if (!phone) {
    const runs = await railRuns(page)
    ac(
      'AC13',
      runs.length === 13 &&
        runs.every(r => RUN_RE.test(r.text)) &&
        runs[0].current === 'true' &&
        runs.filter(r => r.current === 'true').length === 1 &&
        runs[0].text.startsWith('Fri Dec 4,') &&
        runs.at(-1).text.startsWith('Sat Nov 21,'),
      `${w}: rail ${JSON.stringify(runs.slice(0, 2))}`
    )
    // Unread is marked by a dot AND by weight (not color alone). Opening the Dec 4 run read it; Dec 3 is also unread in the fixture? Mark it unread and look.
    ac(
      'AC16',
      runs.every(r => !r.dot || r.weight === '600'),
      `${w}: unread dot without weight`
    )
  }
  // Stepper: older/newer disabled at the ends.
  ac(
    'AC14',
    (await page.locator('#mc-newer').isDisabled()) && !(await page.locator('#mc-older').isDisabled()),
    `${w}: stepper disabled state at the newest run`
  )
  // Scroll lock + inert while open.
  const lock = await page.evaluate(() => {
    const main = document.querySelector('main')
    return { overflow: getComputedStyle(main.parentElement).overflowY, inert: main.inert }
  })
  const scrollBefore = await page.evaluate(() => document.querySelector('main').parentElement.scrollTop)
  await page.mouse.move(box.x > 40 ? 10 : paneBox.x + 5, paneBox.y + 300)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(150)
  const scrolled = (await page.evaluate(() => document.querySelector('main').parentElement.scrollTop)) - scrollBefore
  ac(
    'AC11',
    lock.overflow === 'hidden' && lock.inert === true && scrolled === 0,
    `${w}: scroll lock ${JSON.stringify([lock, scrolled])}`
  )

  // Run switching: rail click (desktop) or Runs sheet (phone), then stepper and keys.
  const histBefore = await page.evaluate(() => history.length)
  await page.locator('[data-mc-vbody]').evaluate(el => {
    el.scrollTop = 400
  })
  if (phone) {
    await dialog(page).getByRole('button', { name: /^Runs/, exact: true }).click()
    const sheetRows = await page.locator('#mc-runs-sheet [data-mc-run]').count()
    ac('AC13', sheetRows === 13, `${w}: sheet rows ${sheetRows}`)
    await shot(page, 'runs-sheet-mobile.png')
    // Esc closes only the sheet.
    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
    ac(
      'AC9',
      (await page.locator('#mc-runs-sheet').count()) === 0 && (await dialog(page).count()) === 1,
      `${w}: Esc with the sheet open must close only the sheet`
    )
    await dialog(page).getByRole('button', { name: /^Runs/, exact: true }).click()
    await page.locator('#mc-runs-sheet [data-mc-run]').nth(2).click()
  } else {
    await page.locator('aside[data-mc-rail] [data-mc-run]').nth(2).click()
  }
  await page.waitForTimeout(300)
  const afterRail = await page.evaluate(() => ({
    hash: location.hash,
    hist: history.length,
    scroll: document.querySelector('[data-mc-vbody]').scrollTop
  }))
  ac(
    'AC14',
    (await meta(page)).includes('Wed, Dec 2'),
    `${w}: rail/sheet click switches to the third run: ${await meta(page)}`
  )
  ac(
    'AC15',
    afterRail.scroll === 0 && afterRail.hist === histBefore && /run=20261202_070100_brief|run=/.test(afterRail.hash),
    `${w}: after switch ${JSON.stringify(afterRail)} (history before ${histBefore})`
  )
  await shot(page, `rail-switch-${w}.png`)
  await page.locator('#mc-newer').click()
  await page.waitForTimeout(200)
  ac('AC14', (await meta(page)).includes('Thu, Dec 3'), `${w}: newer`)
  await page.locator('#mc-older').click()
  await page.waitForTimeout(200)
  ac('AC14', (await meta(page)).includes('Wed, Dec 2'), `${w}: older`)
  await page.locator('[data-mc-vbody]').focus()
  await page.keyboard.press('[')
  await page.waitForTimeout(200)
  ac('AC14', (await meta(page)).includes('Tue, Dec 1'), `${w}: [ key`)
  await page.keyboard.press(']')
  await page.waitForTimeout(200)
  ac('AC14', (await meta(page)).includes('Wed, Dec 2'), `${w}: ] key`)
  // Tab trap, both directions.
  let escaped = 0
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab')
    if (!(await page.evaluate(() => document.querySelector('[role=dialog]').contains(document.activeElement))))
      escaped++
  }
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Shift+Tab')
    if (!(await page.evaluate(() => document.querySelector('[role=dialog]').contains(document.activeElement))))
      escaped++
  }
  ac('AC11', escaped === 0, `${w}: Tab left the dialog ${escaped} times`)
  // Esc closes and focus returns to the row that opened it (the list re-rendered while the run was marked read).
  await page.locator('[data-mc-vbody]').focus()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  const back = await page.evaluate(() => ({
    label: document.activeElement?.innerText,
    open: !!document.querySelector('[role=dialog]'),
    overflow: getComputedStyle(document.querySelector('main').parentElement).overflowY,
    inert: document.querySelector('main').inert
  }))
  ac('AC9', !back.open, `${w}: Esc must close`)
  ac('AC10', (back.label ?? '').startsWith('Daily Executive Briefing'), `${w}: focus after close is ${back.label}`)
  ac('AC11', back.overflow === scrollerBefore && back.inert === false, `${w}: lock released ${JSON.stringify(back)}`)
  // Back button closes: open, then history back.
  await openRow(page, 'Daily Executive Briefing')
  await page.goBack()
  await page.waitForTimeout(300)
  ac('AC9', (await dialog(page).count()) === 0, `${w}: Back must close the viewer`)
  // Scrim click closes.
  await openRow(page, 'Daily Executive Briefing')
  await page.mouse.click(paneBox.x + 3, paneBox.y + 3)
  await page.waitForTimeout(250)
  if (!phone) ac('AC9', (await dialog(page).count()) === 0, `${w}: scrim click must close`)
  else if ((await dialog(page).count()) === 1) await page.locator('#mc-close').click()
  await done(v)
}

async function keyboardChecks(browser, origin) {
  const v = await open(browser, origin, 'desktop')
  const { page } = v
  // Reach the first report row with j, open it with Enter.
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('j')
    if (await page.evaluate(() => document.activeElement?.hasAttribute('data-mc-popup'))) break
  }
  const focused = await page.evaluate(() => document.activeElement?.innerText)
  await page.keyboard.press('Enter')
  await dialog(page).waitFor({ timeout: 5000 })
  const opened = await meta(page)
  ac(
    'AC8',
    /Book|Dock|Triage/.test(focused ?? '') && opened.includes('Dec 4'),
    `Enter opens the focused row (${focused})`
  )
  await page.keyboard.press('[')
  await page.waitForTimeout(150)
  const older = await meta(page)
  await page.keyboard.press(']')
  await page.waitForTimeout(150)
  ac('AC14', older.includes('Dec 3') && (await meta(page)).includes('Dec 4'), `[ and ] step (${older})`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  const label = await page.evaluate(() => document.activeElement?.innerText)
  ac(
    'AC10',
    (label ?? '').split('\n')[0] === (focused ?? '').split('\n')[0],
    `Esc restores focus to ${focused}, got ${label}`
  )
  v.keyboard = { focusedRow: focused, openedMeta: opened, olderMeta: older, restoredTo: label }
  results.set('keyboard', {
    ok: (label ?? '').split('\n')[0] === (focused ?? '').split('\n')[0],
    notes: [],
    detail: v.keyboard
  })
  await done(v)
}

async function runList(browser, origin, w) {
  // Weekly (1 run), long scrolled briefing, wide table + long code (infra scout).
  const v = await open(browser, origin, w)
  const { page } = v
  await openRow(page, 'Weekly chief-of-staff review')
  ac(
    'AC17',
    (await page.locator('aside[data-mc-rail]').count()) === 0 &&
      (await page.getByText('Only run').count()) === 1 &&
      (await page.locator('#mc-older').isDisabled()) &&
      (await page.locator('#mc-newer').isDisabled()),
    `${w}: single-run type`
  )
  await shot(page, `single-run-${w}.png`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)

  await openRow(page, 'Daily Executive Briefing')
  await page.locator('[data-mc-vbody]').evaluate(el => {
    el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) * 0.45)
  })
  await page.waitForTimeout(150)
  const lay = await page
    .locator('[data-mc-vbody]')
    .evaluate(el => ({ sh: el.scrollHeight, ch: el.clientHeight, st: el.scrollTop }))
  ac('AC19', lay.sh > lay.ch * 1.5 && lay.st > 0, `${w}: long report scrolls inside the body ${JSON.stringify(lay)}`)
  await shot(page, `long-report-${w}.png`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)

  await openRow(page, 'ops infra scout')
  const wide = await page.locator('[data-mc-vbody]').evaluate(el => {
    const md = el.querySelector('[data-mc-md]')
    const t = md.querySelector('[data-mc-md-table]')
    const pre = md.querySelector('pre')
    return {
      bodyOverflow: el.scrollWidth - el.clientWidth,
      tableScrolls: t.scrollWidth > t.clientWidth,
      preScrolls: pre.scrollWidth > pre.clientWidth,
      tableFits: t.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1
    }
  })
  ac(
    'AC20',
    wide.bodyOverflow <= 0 && wide.tableScrolls && wide.preScrolls && wide.tableFits,
    `${w}: ${JSON.stringify(wide)}`
  )
  await shot(page, `wide-table-${w}.png`)
  if (w === 'mobile') {
    const sw = await page.evaluate(() => ({
      dlg: document.querySelector('[role=dialog]').scrollWidth - document.querySelector('[role=dialog]').clientWidth,
      pane: document.querySelector('.pane').scrollWidth - document.querySelector('.pane').clientWidth
    }))
    ac('AC29', sw.dlg <= 0 && sw.pane <= 0, `no horizontal overflow ${JSON.stringify(sw)}`)
  }
  await done(v)
}

async function tapTargets(browser, origin) {
  // AC29: at 390 px every control in the viewer is >= 44x44 (boundingBox), in the viewer and in the Runs sheet.
  const v = await open(browser, origin, 'mobile', 'reports-many')
  const { page } = v
  await openRow(page, 'Daily Executive Briefing')
  await dialog(page).getByRole('button', { name: 'Continue with default', exact: true }).click()
  await dialog(page).getByRole('button', { name: /^Runs/, exact: true }).click()
  await page.waitForTimeout(200)
  const sizes = await page.$$eval('[role=dialog] button, [role=dialog] textarea', els =>
    els
      .filter(e => e.getClientRects().length > 0)
      .map(e => {
        const r = e.getBoundingClientRect()
        return {
          name: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40),
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10
        }
      })
  )
  const small = sizes.filter(s => s.w < 44 || s.h < 44)
  ac('AC29', sizes.length > 8 && small.length === 0, `controls under 44px: ${JSON.stringify(small)}`)
  results.get('AC29').measured = { controls: sizes.length, smallest: Math.min(...sizes.map(s => Math.min(s.w, s.h))) }
  await shot(page, 'runs-sheet-many-mobile.png')
  await done(v)
}

async function manyRuns(browser, origin) {
  const ref = await open(browser, origin, 'desktop')
  await openRow(ref.page, 'Daily Executive Briefing')
  const refH = (await dialog(ref.page).boundingBox()).height
  await done(ref)
  const v = await open(browser, origin, 'desktop', 'reports-many')
  const { page } = v
  await openRow(page, 'Daily Executive Briefing')
  const h = (await dialog(page).boundingBox()).height
  const rail = await page.locator('ul[data-mc-rail]').evaluate(el => ({
    n: el.querySelectorAll('[data-mc-run]').length,
    scrolls: el.scrollHeight > el.clientHeight,
    more: el.textContent.includes('Show older (70)')
  }))
  ac(
    'AC18',
    rail.n === 30 && rail.scrolls && rail.more && Math.abs(h - refH) < 1,
    `rail ${JSON.stringify(rail)} dialog ${h} vs ${refH}`
  )
  await dialog(page).getByRole('button', { name: 'Show older (70)', exact: true }).click()
  await page.waitForTimeout(200)
  const all = await page.locator('ul[data-mc-rail] [data-mc-run]').count()
  ac(
    'AC18',
    all === 100 && Math.abs((await dialog(page).boundingBox()).height - refH) < 1,
    `Show older expands to ${all}`
  )
  results.set('Q9', { ok: rail.n === 30 && all === 100, notes: [] })
  await shot(page, 'many-runs-desktop.png')
  await done(v)
}

async function stateChecks(browser, origin) {
  // Loading text: header and rail at once, body "Loading the full report…", Continue disabled.
  const l = await open(browser, origin, 'desktop', 'reports', { transcript: 'slow' })
  await rowOf(l.page, 'Daily Executive Briefing').click()
  await dialog(l.page).waitFor()
  await l.page.waitForTimeout(400)
  const ld = await l.page.evaluate(() => ({
    title: document.getElementById('mc-viewer-title')?.textContent,
    rail: document.querySelectorAll('aside[data-mc-rail] [data-mc-run]').length,
    body: document.querySelector('[data-mc-vbody]').innerText,
    cont: [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.startsWith('Continue with'))
      ?.disabled,
    thread: [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.startsWith('Open thread'))
      ?.disabled,
    archive: [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent === 'Archive')?.disabled
  }))
  ac(
    'AC22',
    ld.title === 'Daily Executive Briefing' &&
      ld.rail === 13 &&
      ld.body.includes('Loading the full report…') &&
      ld.cont === true &&
      ld.thread === false &&
      ld.archive === false,
    `loading ${JSON.stringify(ld)}`
  )
  await shot(l.page, 'loading-desktop.png')
  await done(l)
  // Preview only.
  const p = await open(browser, origin, 'desktop', 'reports', { transcript: 'none' })
  await openRow(p.page, 'Daily Executive Briefing')
  await p.page.waitForTimeout(600)
  const pv = await p.page.locator('[data-mc-vbody]').innerText()
  ac(
    'AC22',
    pv.includes('Executive Briefing') &&
      pv.includes('Only the preview is available here. Open the thread for the full report.'),
    `preview-only ${pv.slice(0, 120)}`
  )
  await shot(p.page, 'preview-only-desktop.png')
  await done(p)
  // Running latest run.
  const r = await open(browser, origin, 'desktop', 'reports-running')
  const sum = await rowOf(r.page, 'ops infra scout').innerText()
  await openRow(r.page, 'ops infra scout')
  const rn = await r.page.evaluate(() => ({
    cont: [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.startsWith('Continue with'))
      ?.disabled,
    copy: document
      .querySelector('[role=dialog] footer')
      .innerText.includes('This run is still going. You can reply once it finishes'),
    railWord: document.querySelector('aside[data-mc-rail] [data-mc-run]').innerText
  }))
  ac(
    'AC23',
    sum.includes('Run in progress') && rn.cont === true && rn.copy && /running/.test(rn.railWord),
    `running ${JSON.stringify(rn)} ${sum}`
  )
  await shot(r.page, 'running-desktop.png')
  await done(r)
}

async function actionChecks(browser, origin) {
  const v = await open(browser, origin, 'desktop')
  const { page } = v
  await openRow(page, 'Daily Executive Briefing')
  // Opening marks only that run read: the Dec 4 run was unread in the fixture, Dec 3 stays as it was.
  const runs0 = await railRuns(page)
  ac('AC15', runs0[0].dot === false, 'the run opened must be marked read')
  // Continue with <bot>: reveals an empty reply box; [ ] j k typed in it do nothing else.
  await dialog(page).getByRole('button', { name: 'Continue with default', exact: true }).click()
  const box = page.locator('[role=dialog] textarea')
  ac(
    'AC24',
    (await box.count()) === 1 &&
      (await box.inputValue()) === '' &&
      (await box.evaluate(el => document.activeElement === el)),
    'reply box empty and focused'
  )
  const metaBefore = await meta(page)
  await page.keyboard.type('[]jk hello')
  await page.waitForTimeout(150)
  ac(
    'AC24',
    (await box.inputValue()) === '[]jk hello' && (await meta(page)) === metaBefore,
    'typing [ ] j k must only type'
  )
  await dialog(page).getByRole('button', { name: 'Send', exact: true }).click()
  await page.waitForTimeout(400)
  ac(
    'AC24',
    v.infos.some(i => i.includes('WRITE prompt.submit')),
    `Send posts a reply: ${JSON.stringify(v.infos.filter(i => i.includes('WRITE')))}`
  )
  // Switching marks the run shown read (and only that run); an unread non-current run is marked by dot AND weight.
  await page.locator('#mc-older').click()
  await page.waitForTimeout(300)
  await dialog(page).getByRole('button', { name: 'Mark unread', exact: true }).click()
  await page.waitForTimeout(300)
  await page.locator('#mc-newer').click()
  await page.waitForTimeout(300)
  const mid = await railRuns(page)
  ac(
    'AC16',
    mid[1].dot === true && mid[1].weight === '600' && mid[1].current === 'false' && mid[0].dot === false,
    `unread non-current run needs dot + weight: ${JSON.stringify(mid.slice(0, 2))}`
  )
  const readWrites = () => v.infos.filter(i => i.includes('WRITE') && i.includes('inbox.read')).length
  const writesBefore = readWrites()
  await dialog(page).locator('[data-mc-run]').nth(1).click()
  await page.waitForTimeout(400)
  const after = await railRuns(page)
  ac(
    'AC15',
    after[1].dot === false && after[0].dot === false && readWrites() > writesBefore,
    `switching marks that run read: ${JSON.stringify(after.slice(0, 2))}`
  )
  await dialog(page).locator('[data-mc-run]').nth(0).click()
  await page.waitForTimeout(300)
  // Mark unread brings the dot back in the rail and on the row.
  await dialog(page).getByRole('button', { name: 'Mark unread', exact: true }).click()
  await page.waitForTimeout(400)
  ac('AC25', (await railRuns(page))[0].dot === true, 'Mark unread: rail dot returns')
  await page.locator('[data-mc-vbody]').focus()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  const dotAfter = await rowOf(page, 'Daily Executive Briefing').evaluate(e => !!e.querySelector('[role=img]'))
  ac('AC25', dotAfter, 'Mark unread: group dot returns')
  await done(v)

  // Archive acts on the viewed run and moves to the next older; the type disappears with its last run.
  const a = await open(browser, origin, 'desktop')
  await openRow(a.page, 'BookOrbit Book Dock Triage')
  const seen = []
  for (let i = 0; i < 4; i++) {
    seen.push((await meta(a.page)).split('·')[1]?.trim())
    await dialog(a.page).getByRole('button', { name: 'Archive', exact: true }).click()
    await a.page.waitForTimeout(600)
    if ((await dialog(a.page).count()) === 0) break
  }
  const still = await a.page.locator('[data-mc-popup]', { hasText: 'BookOrbit Book Dock Triage' }).count()
  ac(
    'AC25',
    seen.length === 4 && new Set(seen).size === 4 && (await dialog(a.page).count()) === 0 && still === 0,
    `archive walk ${JSON.stringify(seen)} rows left ${still}`
  )
  results.get('AC25').measured = { visited: seen }
  await done(a)
}

async function deepLinks(browser, origin) {
  const v = await open(browser, origin, 'desktop')
  const { page } = v
  const url = h =>
    page.evaluate(x => {
      location.hash = x
    }, h)
  // report only -> the latest run; with run -> that run; after a full reload too.
  await url(`#/mission-control?report=${BRIEF}`)
  await dialog(page).waitFor()
  ac('AC26', (await meta(page)).includes('Fri, Dec 4'), 'report= opens the latest run')
  await url(`#/mission-control?report=${BRIEF}&run=20261203_070100_brief`)
  await page.waitForTimeout(300)
  ac('AC26', (await meta(page)).includes('Thu, Dec 3'), 'run= opens that run')
  await page.reload()
  await page.waitForSelector('html[data-harness-ready="1"]', { state: 'attached' })
  await dialog(page).waitFor({ timeout: 8000 })
  ac('AC26', (await meta(page)).includes('Thu, Dec 3'), 'full reload keeps the run open')
  // Unknown run -> latest; unknown report -> list, URL cleaned.
  await url(`#/mission-control?report=${BRIEF}&run=nope`)
  await page.waitForTimeout(300)
  ac('AC26', (await meta(page)).includes('Fri, Dec 4'), 'unknown run falls back to the latest')
  await url('#/mission-control?report=nope')
  await page.waitForTimeout(500)
  ac(
    'AC26',
    (await dialog(page).count()) === 0 && (await page.evaluate(() => location.hash)) === '#/mission-control',
    'unknown report falls back to the list'
  )
  // Cold deep link into a fresh page load.
  await page.goto(
    `${origin}/?scenario=reports&theme=dark&w=desktop#/mission-control?report=${BRIEF}&run=20261202_070100_brief`
  )
  await dialog(page).waitFor({ timeout: 10000 })
  ac('AC26', (await meta(page)).includes('Wed, Dec 2'), 'cold load of a deep link')
  await done(v)
}

async function themes(browser, origin) {
  for (const theme of ['light', 'skin']) {
    const v = await open(browser, origin, 'desktop', 'reports', {}, theme)
    await openRow(v.page, 'Daily Executive Briefing')
    await shot(v.page, `modal-${theme}-desktop.png`)
    const colors = await v.page.evaluate(
      () => getComputedStyle(document.querySelector('[role=dialog]')).backgroundColor
    )
    ac('AC30', colors !== 'rgba(0, 0, 0, 0)', `${theme}: dialog background ${colors}`)
    await done(v)
  }
  // Theme variables only: no color literal in the new UI source.
  const bad = []
  for (const f of ['src/ui/viewer-style.ts', 'src/ui/report-viewer.tsx', 'src/ui/reports.tsx']) {
    const src = readFileSync(join(ROOT, f), 'utf8')
    if (/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(src)) bad.push(f)
  }
  ac('AC30', bad.length === 0, `color literals in ${bad}`)
}

const harness = await startHarness()
let browser
try {
  browser = await launch()
  await emptyAndLoading(browser, harness.origin)
  for (const w of ['desktop', 'mobile']) {
    await listChecks(browser, harness.origin, w)
    await viewerChecks(browser, harness.origin, w)
    await runList(browser, harness.origin, w)
  }
  await keyboardChecks(browser, harness.origin)
  await tapTargets(browser, harness.origin)
  await manyRuns(browser, harness.origin)
  await stateChecks(browser, harness.origin)
  await actionChecks(browser, harness.origin)
  await deepLinks(browser, harness.origin)
  await themes(browser, harness.origin)
} finally {
  if (browser) await browser.close()
  harness.stop()
}

ac('AC32', consoleErrors.length === 0, `console errors: ${consoleErrors.join(' | ')}`)
const order = [...results.keys()].sort(
  (a, b) => (Number(a.replace(/\D/g, '')) || 999) - (Number(b.replace(/\D/g, '')) || 999)
)
const table = Object.fromEntries(order.map(k => [k, results.get(k)]))
writeFileSync(join(OUT, 'results.json'), `${JSON.stringify(table, null, 2)}\n`)
let bad = 0
for (const k of order) {
  const r = results.get(k)
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${k}${r.ok ? '' : `  ${r.notes.join(' ; ')}`}`)
  if (!r.ok) bad++
}
if (bad > 0) {
  console.error(`reports: ${bad} criteria failed`)
  process.exit(1)
}
console.log('reports: ok (screenshots and results.json in docs/visual-checks/reports/)')
