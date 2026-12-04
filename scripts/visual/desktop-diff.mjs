// Desktop regression diff (improve-mobile-layout design D9): the phone layout must leave desktop pixel-identical.
// Captures five desktop shots twice, once from the base bundle (`git show <rev>:desktop/plugin.js`, rev from
// `--base <rev>`, default efbbdb0, served via MC_PLUGIN_BUNDLE) and once from the working desktop/plugin.js:
//   frame 1 (frame1, busy, t_3b3fb006 expanded, dark), frame 3 (frame3, healthy, dark), and the live fallback
//   (t_4853e306 expanded) in dark, light and skin.
// Same browser, clock, viewport and deviceScaleFactor 1 for both, animations off. Each pair is compared pixel by
// pixel in Chromium (both PNGs drawn to canvases, getImageData arrays compared). The tolerance is zero.
// On any difference it writes a red-overlay PNG per differing shot to docs/visual-checks/desktop-diff/ and exits 1.
// `--above-reports` compares only the part of the pane above the Reports section.
// No new dependency: Playwright is already used by the other visual scripts.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { baseBundle, baseRev, CLOCK, launch, openHarness, ROOT, shootPane, startHarness } from './browser.mjs'

const OUT = join(ROOT, 'docs', 'visual-checks', 'desktop-diff')
const SHOTS = [
  { name: 'frame-1', scenario: 'frame1', theme: 'dark', open: 't_3b3fb006', clock: CLOCK.morning },
  { name: 'frame-3', scenario: 'frame3', theme: 'dark', open: null, clock: CLOCK.afternoon },
  ...['dark', 'light', 'skin'].map(theme => ({
    name: `live-fallback-${theme}`,
    scenario: 'live-fallback',
    theme,
    open: 't_4853e306',
    clock: CLOCK.morning
  }))
]

/** Compares two PNG buffers in the browser. Resolves to { width, height, differing, diffPng (Buffer|null) }. */
async function compare(page, a, b) {
  const r = await page.evaluate(
    async ([aUrl, bUrl]) => {
      const load = async url => {
        const img = new Image()
        img.src = url
        await img.decode()
        const c = document.createElement('canvas')
        c.width = img.naturalWidth
        c.height = img.naturalHeight
        const g = c.getContext('2d', { willReadFrequently: true })
        g.drawImage(img, 0, 0)
        return { c, g, data: g.getImageData(0, 0, c.width, c.height).data }
      }
      const [x, y] = await Promise.all([load(aUrl), load(bUrl)])
      const width = Math.max(x.c.width, y.c.width)
      const height = Math.max(x.c.height, y.c.height)
      const sameSize = x.c.width === y.c.width && x.c.height === y.c.height
      let differing = 0
      const out = document.createElement('canvas')
      out.width = width
      out.height = height
      const og = out.getContext('2d')
      og.globalAlpha = 0.35
      og.drawImage(y.c, 0, 0)
      og.globalAlpha = 1
      og.fillStyle = '#ff0033'
      for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          const inX = px < x.c.width && py < x.c.height
          const inY = px < y.c.width && py < y.c.height
          let same = inX && inY
          if (same) {
            const ix = (py * x.c.width + px) * 4
            const iy = (py * y.c.width + px) * 4
            for (let k = 0; k < 4; k++) if (x.data[ix + k] !== y.data[iy + k]) same = false
          }
          if (!same) {
            differing++
            og.fillRect(px, py, 1, 1)
          }
        }
      }
      return {
        width,
        height,
        sameSize,
        differing,
        diff: differing === 0 ? null : out.toDataURL('image/png')
      }
    },
    [`data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`]
  )
  return {
    ...r,
    diffPng: r.diff === null ? null : Buffer.from(r.diff.slice('data:image/png;base64,'.length), 'base64')
  }
}

/** `--above-reports`: compare only what is above the Reports section (Needs you and In flight), for a change that
 * touches Reports only (reports-modal AC31). */
const ABOVE_REPORTS = process.argv.includes('--above-reports')

async function shoot(browser, origin, s, file) {
  const { page, errors, close } = await openHarness(browser, origin, { ...s, w: 'desktop' })
  try {
    if (ABOVE_REPORTS) {
      // A fixed viewport, not the grown one: the Reports section's height differs between the two bundles, and the
      // grown viewport then changes how Chromium rasterizes text above it (sub-pixel only, same DOM and styles).
      await page.setViewportSize({ width: page.viewportSize().width, height: 1500 })
      await page.waitForTimeout(200)
      const clip = await page.evaluate(() => {
        const pane = document.querySelector('.pane').getBoundingClientRect()
        const reports = [...document.querySelectorAll('.pane h2')].find(h => h.textContent.trim().endsWith('Reports'))
        const top = reports.closest('section').getBoundingClientRect().top
        return { x: pane.x, y: pane.y, width: pane.width, height: top - pane.y }
      })
      await page.screenshot({ path: file, clip, animations: 'disabled' })
    } else {
      await shootPane(page, file)
    }
  } finally {
    await close()
  }
  return errors
}

async function main() {
  const rev = baseRev()
  // A fresh, uniquely named private directory (never a pre-existing one); removed in the finally below.
  const tmp = mkdtempSync(join(tmpdir(), 'mc-desktop-diff-'))
  let bundle
  let base
  let current
  let browser
  let failed = false
  try {
    rmSync(OUT, { recursive: true, force: true })
    bundle = baseBundle(rev)
    base = await startHarness(bundle.file)
    current = await startHarness()
    browser = await launch()
    const page = await browser.newPage()
    for (const s of SHOTS) {
      const files = { base: join(tmp, `${s.name}-base.png`), current: join(tmp, `${s.name}-current.png`) }
      const errors = [
        ...(await shoot(browser, base.origin, s, files.base)),
        ...(await shoot(browser, current.origin, s, files.current))
      ]
      if (errors.length > 0) {
        failed = true
        console.error(`desktop-diff: console errors in ${s.name}:\n  ${errors.join('\n  ')}`)
      }
      const r = await compare(page, readFileSync(files.base), readFileSync(files.current))
      const size = r.sameSize ? `${r.width}x${r.height}` : `size differs (${r.width}x${r.height} max)`
      if (r.differing === 0) {
        console.log(`desktop-diff: ${s.name}: 0 differing pixels (${size})`)
      } else {
        failed = true
        mkdirSync(OUT, { recursive: true })
        const file = join(OUT, `${s.name}.png`)
        writeFileSync(file, r.diffPng)
        console.error(`desktop-diff: ${s.name}: ${r.differing} differing pixels (${size}); see ${file}`)
      }
    }
  } finally {
    try {
      await browser?.close()
    } finally {
      try {
        base?.stop()
        current?.stop()
      } finally {
        try {
          rmSync(tmp, { recursive: true, force: true })
        } finally {
          bundle?.cleanup()
        }
      }
    }
  }
  if (failed) {
    console.error(`desktop-diff: FAIL against ${rev} (zero tolerance)`)
    process.exit(1)
  }
  console.log(`desktop-diff: ok, desktop is pixel-identical to ${rev}`)
}

await main()
