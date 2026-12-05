// Phone report-viewer check (fix-mobile-report-viewer): opens a report in the harness at 360, 390 and 430 px with the
// host titlebar stand-in (?titlebar=1), screenshots it, and measures the layout. Fails when, at any width,
//   - a viewer control or the title overlaps a host titlebar control (or the band they sit in),
//   - a viewer control is under 44 x 44 px, or a control glyph is under 20 px,
//   - the viewer's header is wider than the pane, or
//   - the last line of a scrolled-to-the-end report sits under the footer (or its fade) instead of clear of it.
// Run: `npm run build && node scripts/visual/mobile-viewer.mjs [--out <dir>] [--base <rev>] [--no-assert]`.
//   --base <rev>  render the bundle committed at <rev> (the "before" capture); --out defaults to
//   docs/visual-checks/mobile-viewer/after. --no-assert prints the measurements without failing (for "before").
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { baseBundle, launch, openHarness, ROOT, startHarness } from './browser.mjs'

const argv = process.argv
const arg = name => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : null
}
const OUT = resolve(arg('--out') ?? join(ROOT, 'docs', 'visual-checks', 'mobile-viewer', 'after'))
const REV = arg('--base')
const ASSERT = !argv.includes('--no-assert')
mkdirSync(OUT, { recursive: true })

const CLOCK = new Date(2026, 11, 4, 11, 30, 0)
const WIDTHS = { m360: 360, mobile: 390, m430: 430 }
const failures = []
const fail = (w, msg) => failures.push(`${w}px: ${msg}`)

const base = REV ? baseBundle(REV) : null
const harness = await startHarness(base?.file ?? null)
const browser = await launch()
try {
  for (const [mode, px] of Object.entries(WIDTHS)) {
    const v = await openHarness(browser, harness.origin, {
      scenario: 'reports',
      theme: 'dark',
      w: mode,
      clock: CLOCK,
      extra: { titlebar: 1 }
    })
    const { page } = v
    await page.waitForSelector('[data-mc-popup]', { timeout: 15000 })
    await page.locator('[data-mc-popup]', { hasText: 'Daily Executive Briefing' }).first().click()
    await page.locator('[role=dialog]').waitFor({ timeout: 8000 })
    await page.waitForTimeout(400)

    const shot = name => page.locator('.pane').screenshot({ path: join(OUT, name), animations: 'disabled' })
    await shot(`viewer-${px}.png`)

    const m = await page.evaluate(() => {
      const box = el => {
        const r = el.getBoundingClientRect()
        return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }
      }
      const q = s => document.querySelector(s)
      const dialog = q('[role=dialog]')
      const pane = q('.pane').getBoundingClientRect()
      const named = {
        title: q('#mc-viewer-title'),
        meta: q('#mc-viewer-meta'),
        older: q('#mc-older'),
        newer: q('#mc-newer'),
        close: q('#mc-close'),
        runs: [...dialog.querySelectorAll('button')].find(b => /^Runs/.test(b.textContent.trim()))
      }
      const out = { pane: { x: pane.x, y: pane.y, w: pane.width }, controls: {}, host: [] }
      for (const [k, el] of Object.entries(named)) if (el) out.controls[k] = box(el)
      for (const el of document.querySelectorAll('.host-tool')) out.host.push(box(el))
      // The visible glyph: the span inside the icon buttons (the SVG when there is one).
      const glyph = el => {
        const g = el?.querySelector('svg, span')
        if (!g) return null
        const r = g.getBoundingClientRect()
        return { w: r.width, h: r.height, fs: parseFloat(getComputedStyle(g).fontSize) }
      }
      out.glyphs = { older: glyph(named.older), newer: glyph(named.newer), close: glyph(named.close) }
      const head = named.title.closest('[role=dialog] > div')
      out.head = box(head)
      // Footer buttons.
      const foot = dialog.querySelector('footer')
      out.foot = box(foot)
      out.footButtons = [...foot.querySelectorAll('button, a')].map(b => ({
        text: b.textContent.trim(),
        ...box(b),
        fs: parseFloat(getComputedStyle(b).fontSize),
        clipped: b.scrollWidth > b.clientWidth + 0.5
      }))
      // Scroll the body to its end and find the last rendered text line.
      const body = dialog.querySelector('[data-mc-vbody]')
      body.scrollTop = body.scrollHeight
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
      let lastBottom = 0
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(n)
        for (const r of range.getClientRects()) lastBottom = Math.max(lastBottom, r.bottom)
      }
      out.lastTextBottom = lastBottom
      out.bodyBottom = body.getBoundingClientRect().bottom
      out.footTop = foot.getBoundingClientRect().top
      out.scrollable = body.scrollHeight > body.clientHeight
      return out
    })
    await shot(`viewer-${px}-scrolled-end.png`)

    // Overlaps with the host chrome.
    const hit = (a, b) => a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y
    for (const [name, c] of Object.entries(m.controls)) {
      for (const hbox of m.host) if (hit(c, hbox)) fail(px, `${name} overlaps a host titlebar control`)
      if (c.r > m.pane.x + m.pane.w + 0.5) fail(px, `${name} runs past the pane's right edge`)
    }
    // The host's touch titlebar band is 44 px tall (TOUCH_TITLEBAR_HEIGHT); nothing of the viewer may start inside it.
    const hostBottom = m.pane.y + 44
    for (const name of ['title', 'older', 'newer', 'runs', 'close']) {
      const c = m.controls[name]
      if (c && c.y < hostBottom)
        fail(px, `${name} starts at y=${c.y.toFixed(1)} inside the host titlebar band (to ${hostBottom})`)
    }
    for (const name of ['older', 'newer', 'runs', 'close']) {
      const c = m.controls[name]
      if (!c) fail(px, `${name} control missing`)
      else if (c.w < 44 - 0.5 || c.h < 44 - 0.5)
        fail(px, `${name} is ${c.w.toFixed(1)} x ${c.h.toFixed(1)}, under 44 x 44`)
    }
    for (const name of ['older', 'newer', 'close']) {
      const g = m.glyphs[name]
      if (!g || Math.max(g.w, g.h, g.fs) < 20) fail(px, `${name} glyph is under 20 px (${JSON.stringify(g)})`)
    }
    for (const b of m.footButtons) {
      if (b.h < 44 - 0.5 || b.w < 44 - 0.5)
        fail(px, `footer "${b.text}" is ${b.w.toFixed(1)} x ${b.h.toFixed(1)}, under 44 x 44`)
      if (b.clipped) fail(px, `footer "${b.text}" label is wider than its button`)
      if (b.fs < 14) fail(px, `footer "${b.text}" font is ${b.fs}px, under 14`)
    }
    if (m.scrollable && m.lastTextBottom > m.footTop - 8) {
      fail(
        px,
        `last text line ends at ${m.lastTextBottom.toFixed(1)}, within 8 px of the footer top ${m.footTop.toFixed(1)}`
      )
    }
    console.log(
      `${px}px  title y=${m.controls.title?.y.toFixed(0)}  older ${m.controls.older?.w}x${m.controls.older?.h}  runs ${m.controls.runs?.w.toFixed(0)}x${m.controls.runs?.h}  close ${m.controls.close?.w}x${m.controls.close?.h}  glyphs ${JSON.stringify(m.glyphs)}  footer ${m.footButtons.map(b => `${b.text}:${b.w.toFixed(0)}x${b.h.toFixed(0)}@${b.fs}`).join(' ')}  lastText=${m.lastTextBottom.toFixed(0)} footTop=${m.footTop.toFixed(0)}`
    )
    await v.close()
  }
} finally {
  await browser.close()
  harness.stop()
  base?.cleanup()
}
if (failures.length > 0) {
  console.log(`\n${failures.length} finding(s):\n- ${failures.join('\n- ')}`)
  if (ASSERT) process.exit(1)
} else {
  console.log('\nphone report viewer: no collisions, tap targets and glyphs in range, last line clear of the footer')
}
