// Shared helpers for the visual-check scripts (render-frames, capture, contrast).
// Finds a Chromium without downloading anything: PLAYWRIGHT_CHROMIUM_PATH, else the Playwright browser cache.
// Chromium runs with its sandbox on. MC_VISUAL_NO_SANDBOX=1 turns it off, only for hosts that cannot run the
// sandbox (e.g. some containers or root on Linux).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, platform, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Executable paths inside a Playwright cache folder, newest layout first. */
const EXECUTABLES = {
  win32: ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe'],
  darwin: [
    'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac/Chromium.app/Contents/MacOS/Chromium'
  ],
  linux: ['chrome-linux64/chrome', 'chrome-linux/chrome']
}

function cacheDirs() {
  const dirs = []
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) dirs.push(process.env.PLAYWRIGHT_BROWSERS_PATH)
  if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, 'ms-playwright'))
  dirs.push(join(homedir(), '.cache', 'ms-playwright'))
  dirs.push(join(homedir(), 'Library', 'Caches', 'ms-playwright'))
  return dirs
}

/** The Chromium executable to launch, or throws a message saying how to provide one. Never downloads. */
export function findChromium() {
  const explicit = process.env.PLAYWRIGHT_CHROMIUM_PATH
  if (explicit) {
    if (existsSync(explicit)) return explicit
    throw new Error(`PLAYWRIGHT_CHROMIUM_PATH is set but does not exist: ${explicit}`)
  }
  const names = EXECUTABLES[platform()] ?? EXECUTABLES.linux
  for (const dir of cacheDirs()) {
    if (!existsSync(dir)) continue
    // chromium-<revision>, newest revision first.
    const revisions = readdirSync(dir)
      .map(n => /^chromium-(\d+)$/.exec(n))
      .filter(m => m !== null)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
    for (const m of revisions) {
      for (const name of names) {
        const exe = join(dir, m[0], name)
        if (existsSync(exe)) return exe
      }
    }
  }
  throw new Error(
    [
      'No Chromium found for the visual checks (nothing is downloaded at run time).',
      'Either set PLAYWRIGHT_CHROMIUM_PATH to a Chrome, Edge or Chromium executable,',
      'or install the Playwright Chromium once with: npx playwright-core install chromium',
      `Searched: ${cacheDirs().join(', ')}`
    ].join('\n')
  )
}

/** Launches headless Chromium through playwright-core with fixed rendering flags (stable screenshots). */
export async function launch() {
  const { chromium } = await import('playwright-core')
  return chromium.launch({
    executablePath: findChromium(),
    headless: true,
    chromiumSandbox: process.env.MC_VISUAL_NO_SANDBOX !== '1',
    args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb', '--hide-scrollbars']
  })
}

/** A free TCP port on 127.0.0.1. */
export function freePort() {
  return new Promise((ok, fail) => {
    const s = createServer()
    s.once('error', fail)
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      s.close(() => ok(port))
    })
  })
}

/** The revision the "before" images and the desktop diff render (the branch base of improve-mobile-layout). */
export const BASE_REV = 'efbbdb0'

/** `--base <rev>` from argv, else BASE_REV. */
export function baseRev(argv = process.argv) {
  const i = argv.indexOf('--base')
  return i >= 0 && argv[i + 1] ? argv[i + 1] : BASE_REV
}

/** Writes `git show <rev>:desktop/plugin.js` to a fresh temp directory. Returns { file, cleanup }: file is the bundle
 * path (for MC_PLUGIN_BUNDLE); cleanup removes the temp directory (idempotent; call it in a finally block). */
export function baseBundle(rev = BASE_REV) {
  // Resolve the CLI-supplied revision to a commit ID first, so a leading dash can never reach git show as an option.
  const commit = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${rev}^{commit}`], {
    cwd: ROOT,
    encoding: 'utf8'
  }).trim()
  if (!/^[0-9a-f]{40,64}$/.test(commit)) throw new Error(`--base: not a commit: ${rev}`)
  const bytes = execFileSync('git', ['show', `${commit}:desktop/plugin.js`], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 })
  const dir = mkdtempSync(join(tmpdir(), 'mc-base-'))
  const cleanup = () => rmSync(dir, { recursive: true, force: true })
  const file = join(dir, 'plugin.js')
  try {
    writeFileSync(file, bytes)
  } catch (e) {
    cleanup()
    throw e
  }
  return { file, cleanup }
}

/** Starts scripts/harness/serve.mjs on port 0 and reads the port it bound from its first stdout line, so no other
 * process can take the port between choosing and binding it. `bundle`: an alternate plugin bundle to serve at
 * /desktop/plugin.js (MC_PLUGIN_BUNDLE); default the working desktop/plugin.js. Resolves to { origin, stop }. */
export async function startHarness(bundle = null) {
  const { spawn } = await import('node:child_process')
  const child = spawn(process.execPath, [join(ROOT, 'scripts', 'harness', 'serve.mjs')], {
    cwd: ROOT,
    env: { ...process.env, PORT: '0', MC_PLUGIN_BUNDLE: bundle ?? '' },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  let out = ''
  const port = await new Promise((ok, fail) => {
    child.stdout.on('data', d => {
      out += d.toString()
      const m = /harness: http:\/\/127\.0\.0\.1:(\d+)\//.exec(out)
      if (m) ok(Number(m[1]))
    })
    child.once('exit', code => fail(new Error(`harness exited early (${code})`)))
  })
  return { origin: `http://127.0.0.1:${port}`, stop: () => child.kill() }
}

/** Fixed harness clock (local time): the design frames are set mid-morning (frame 1) and mid-afternoon (frame 3). */
export const CLOCK = {
  morning: new Date(2026, 11, 3, 11, 30, 0),
  afternoon: new Date(2026, 11, 3, 15, 30, 0)
}

/** Harness pane width per ?w= mode: desktop 1100, phone (design frame 5) 400, mobile (iPhone) 390. */
export const PANE_WIDTHS = { desktop: 1100, phone: 400, mobile: 390, m360: 360, m430: 430, l844: 844 }

/**
 * Opens one harness view and waits until it has settled (<html data-harness-ready>).
 * opts: { scenario, theme, w ('desktop'|'phone'|'mobile'), open (card id to expand), keys, clock (Date), extra (more query params,
 * e.g. { transcript: 'slow', delay: 4000 }) }.
 * Only the harness origin is reachable: every other request (other hosts, other 127.0.0.1 ports) is aborted,
 * so a check can never depend on the network or on another local service.
 * Resolves to { page, errors } where errors collects console errors and page errors.
 */
export async function openHarness(browser, origin, opts) {
  const w = PANE_WIDTHS[opts.w] ? opts.w : 'desktop'
  const context = await browser.newContext({
    viewport: { width: PANE_WIDTHS[w] + 210, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    colorScheme: opts.theme === 'dark' ? 'dark' : 'light'
  })
  const page = await context.newPage()
  const errors = []
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  )
  if (opts.clock) await page.clock.setFixedTime(opts.clock)
  const q = new URLSearchParams({ scenario: opts.scenario, theme: opts.theme, w })
  if (opts.open) q.set('open', opts.open)
  if (opts.keys) q.set('keys', opts.keys)
  for (const [k, val] of Object.entries(opts.extra ?? {})) q.set(k, String(val))
  await page.goto(`${origin}/?${q}`)
  try {
    await page.waitForSelector('html[data-harness-ready="1"]', { state: 'attached', timeout: 20000 })
  } catch (e) {
    await context.close()
    throw new Error(`harness did not settle for ${q}: ${errors.join(' | ') || (e instanceof Error ? e.message : e)}`)
  }
  return { page, errors, close: () => context.close() }
}

/** Screenshots the whole plugin pane: grows the viewport until the page's own scroller no longer scrolls. */
export async function shootPane(page, path) {
  await growToContent(page)
  return page.locator('.pane').screenshot({ path, animations: 'disabled' })
}

/** Grows the viewport until the page's own scroller no longer scrolls, so every section is fully on screen. */
export async function growToContent(page) {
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
}
