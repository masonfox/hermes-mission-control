// Zero-dependency static server for the render harness: http://127.0.0.1:4317/
// Serves scripts/harness/* at the root and the real bundle at /desktop/plugin.js. Run `npm run build` first.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const PORT = Number(process.env.PORT ?? 4317)
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
}

function resolvePath(urlPath) {
  if (urlPath === '/desktop/plugin.js') return join(ROOT, 'desktop', 'plugin.js')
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
  console.log(`Mission Control harness: http://127.0.0.1:${PORT}/`)
  console.log('  ?scenario=busy|healthy|degraded  ?theme=dark|light|skin  ?w=desktop|phone')
})
