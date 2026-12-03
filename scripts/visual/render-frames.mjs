// Renders design frames 1, 3 and 5 (PDF pages 1, 3 and 5 of the round-2 design PDF) to
// docs/visual-checks/design/frame-{1,3,5}.png with pdf.js inside headless Chromium (design D7).
// Run once; the PNGs are committed. Deterministic: two runs give byte-identical files.
// No network: pdf.js, its fonts and the PDF are served from this machine on 127.0.0.1.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { freePort, launch, ROOT } from './browser.mjs'

const PDF = join(ROOT, 'docs', 'design', 'Mission Control — Design Directions.pdf')
const OUT = join(ROOT, 'docs', 'visual-checks', 'design')
/** PDF page → output width in pixels (the page is scaled to it): about 1.5x a 1100px desktop pane, 2x a phone. */
const PAGES = { 1: 1600, 3: 1600, 5: 760 }
const PDFJS = join(ROOT, 'node_modules', 'pdfjs-dist')

const PAGE_HTML = `<!doctype html><meta charset="utf-8"><body style="margin:0">
<script type="module">
import * as pdfjs from '/pdfjs/build/pdf.mjs'
pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/build/pdf.worker.mjs'
const doc = await pdfjs.getDocument({
  url: '/doc.pdf',
  standardFontDataUrl: '/pdfjs/standard_fonts/',
  cMapUrl: '/pdfjs/cmaps/',
  cMapPacked: true,
  isEvalSupported: false,
  useSystemFonts: false
}).promise
window.renderPage = async (n, width) => {
  const page = await doc.getPage(n)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: width / base.width })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  const ctx = canvas.getContext('2d')
  await page.render({ canvas, canvasContext: ctx, viewport }).promise
  page.cleanup()
  // Each frame sits at the top of a taller white page: crop the plain white tail.
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  let bottom = canvas.height
  rows: while (bottom > 1) {
    const start = (bottom - 1) * canvas.width * 4
    for (let i = start; i < start + canvas.width * 4; i += 4)
      if (px[i] < 250 || px[i + 1] < 250 || px[i + 2] < 250) break rows
    bottom--
  }
  const out = document.createElement('canvas')
  out.width = canvas.width
  out.height = bottom
  out.getContext('2d').drawImage(canvas, 0, 0)
  return out.toDataURL('image/png')
}
window.ready = true
</script>`

const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.pdf': 'application/pdf' }

function serve(port) {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    let file = null
    if (path === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE_HTML)
      return
    }
    if (path === '/doc.pdf') file = PDF
    else if (/^\/pdfjs\/(build|standard_fonts|cmaps|wasm)\/[\w.-]+$/.test(path)) file = join(PDFJS, path.slice(7))
    if (file === null) {
      res.writeHead(404).end()
      return
    }
    try {
      const body = readFileSync(file)
      const ext = /\.[a-z]+$/.exec(file)?.[0] ?? ''
      res.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise(ok => server.listen(port, '127.0.0.1', () => ok(server)))
}

const port = await freePort()
const server = await serve(port)
// Each resource is released even if a later one fails to start or to close.
let browser
try {
  browser = await launch()
} catch (e) {
  server.close()
  throw e
}
try {
  const page = await browser.newPage()
  page.on('pageerror', e => console.error('[render-frames] page error:', e.message))
  const origin = `http://127.0.0.1:${port}`
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  )
  await page.goto(`${origin}/`)
  await page.waitForFunction(() => window.ready === true)
  mkdirSync(OUT, { recursive: true })
  for (const [n, width] of Object.entries(PAGES).map(([k, w]) => [Number(k), w])) {
    const url = await page.evaluate(([p, w]) => window.renderPage(p, w), [n, width])
    const file = join(OUT, `frame-${n}.png`)
    writeFileSync(file, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
    console.log(`render-frames: wrote ${file}`)
  }
} finally {
  try {
    await browser.close()
  } finally {
    server.close()
  }
}
