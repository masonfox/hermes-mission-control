// AC27 proof runner. Serves out/ + index.html, drives Chrome, prints a result table.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const html = readFileSync('index.html'), js = readFileSync('out/app.js')
const srv = createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname
  if (p === '/app.js') { r.setHeader('content-type', 'text/javascript'); r.end(js) } else { r.setHeader('content-type', 'text/html'); r.end(html) }
}).listen(0, '127.0.0.1')
await new Promise(ok => srv.once('listening', ok))
const origin = `http://127.0.0.1:${srv.address().port}`
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const rows = []
async function probe(name, url, { reloads = 3 } = {}) {
  const ctx = await browser.newContext(); const page = await ctx.newPage()
  const errs = []; page.on('pageerror', e => errs.push(e.message))
  await page.goto(origin + url); await page.waitForTimeout(900)
  const snap = async label => {
    const s = await page.evaluate(() => ({
      hash: location.hash, mc: !!document.querySelector('#mc'), chat: !!document.querySelector('#chat'),
      report: document.querySelector('#mc')?.dataset.report, run: document.querySelector('#mc')?.dataset.run,
      rsearch: document.querySelector('#mc')?.dataset.routerSearch, rpath: document.querySelector('#mc')?.dataset.routerPathname,
      attempts: window.__resumeAttempts ?? []
    }))
    rows.push({ probe: name, step: label, ...s, errs: errs.length })
    return s
  }
  const out = [await snap('cold load')]
  for (let i = 1; i <= reloads; i++) { await page.reload(); await page.waitForTimeout(900); out.push(await snap(`reload ${i}`)) }
  await ctx.close(); return out
}
const DEEP = '#/mission-control?report=77c0a1e4b3d9&run=20261204_070100_brief'
const results = {
  fixed_query_run: await probe('FIX on  | query+run', `/?fix=1${DEEP}`),
  fixed_query_latest: await probe('FIX on  | query, no run', '/?fix=1#/mission-control?report=77c0a1e4b3d9'),
  fixed_bare: await probe('FIX on  | bare #/mission-control', '/?fix=1#/mission-control'),
  control_unfixed: await probe('FIX off | query+run (control)', `/?fix=0${DEEP}`, { reloads: 1 }),
  fallback_path_form: await probe('FIX on  | fallback path form', '/?fix=1#/mission-control/reports/77c0a1e4b3d9/20261204_070100_brief', { reloads: 1 })
}
await browser.close(); srv.close()
console.table(rows.map(r => ({ probe: r.probe, step: r.step, hash: r.hash, mc: r.mc, chat: r.chat, report: r.report, run: r.run, resumeAttempts: r.attempts.join(',') })))
const ok = k => results[k].every(s => s.mc && s.report === '77c0a1e4b3d9')
const verdict = {
  'AC27 query deep link survives cold load + 3 reloads (fix on)': ok('fixed_query_run') && results.fixed_query_run.every(s => s.run === '20261204_070100_brief' && s.hash === DEEP && s.attempts.length === 0),
  'AC26 report only (latest) survives reload': ok('fixed_query_latest') && results.fixed_query_latest.every(s => s.run === ''),
  'bare route survives (t_48979450 regression)': results.fixed_bare.every(s => s.mc),
  'control: WITHOUT the fix the same URL is bounced to a new chat (harness detects the bug)': results.control_unfixed.some(s => !s.mc && s.attempts.length > 0),
  'fallback path form is NOT a valid plugin route (never reaches Mission Control)': results.fallback_path_form.every(s => !s.mc)
}
console.log(JSON.stringify(verdict, null, 2))
process.exit(Object.values(verdict).every(Boolean) ? 0 : 1)
