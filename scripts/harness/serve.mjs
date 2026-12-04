// Zero-network static server for the render harness: http://127.0.0.1:4317/ (PORT=0 binds a free port; the first
// stdout line, "Mission Control harness: http://127.0.0.1:<port>/", names the port actually bound).
// Serves scripts/harness/* at the root (including React as ES modules from scripts/harness/vendor/, built by
// build-vendor.mjs, so no CDN is needed), the real bundle at /desktop/plugin.js (run `npm run build` first), and the
// ask-block fixtures under /fixtures/ask-block/ (read by the live-fallback scenario).
// MC_PLUGIN_BUNDLE=<path> serves that file at /desktop/plugin.js instead (the visual check uses it to render a
// pre-change bundle, e.g. `git show efbbdb0:desktop/plugin.js`, for the before images and the desktop diff).
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const ASK_FIXTURES = join(ROOT, 'tests', 'ts', 'fixtures', 'ask-block')
const PORT = Number(process.env.PORT ?? 4317)
const BUNDLE = process.env.MC_PLUGIN_BUNDLE ? resolve(process.env.MC_PLUGIN_BUNDLE) : join(ROOT, 'desktop', 'plugin.js')
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
}

function resolvePath(urlPath) {
  if (urlPath === '/desktop/plugin.js') return BUNDLE
  const fixture = /^\/fixtures\/ask-block\/([\w.-]+\.txt)$/.exec(urlPath)
  if (fixture) return join(ASK_FIXTURES, fixture[1])
  const rel = normalize(decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath)).replace(/^[/\\]+/, '')
  const full = resolve(HERE, rel)
  return full === HERE || full.startsWith(HERE + sep) ? full : null
}

const server = createServer(async (req, res) => {
  let file
  try {
    file = resolvePath(new URL(req.url ?? '/', 'http://localhost').pathname)
  } catch {
    res.writeHead(400).end('bad request')
    return
  }
  if (file === null || req.method !== 'GET') {
    res.writeHead(404).end('not found')
    return
  }
  try {
    const body = await readFile(file)
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store'
    })
    res.end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
})

server.listen(PORT, '127.0.0.1', () => {
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : PORT
  console.log(`Mission Control harness: http://127.0.0.1:${port}/`)
  console.log(
    '  ?scenario=busy|healthy|degraded|frame1|frame3|live-fallback|mobile  ?theme=dark|light|skin  ?w=desktop|phone|mobile'
  )
  console.log('  ?open=<card id>  expands that item;  ?keys=j,j,Enter  replays key presses after load')
})
