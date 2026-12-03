import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { test } from 'node:test'

function freePort(): Promise<number> {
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

function get(port: number, path: string): Promise<number> {
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method: 'GET' }, res => {
      res.resume()
      res.on('end', () => ok(res.statusCode ?? 0))
    })
    req.once('error', fail)
    req.end()
  })
}

test('the harness server answers malformed URL encoding with 400 and keeps running', async () => {
  const port = await freePort()
  const child = spawn(process.execPath, ['scripts/harness/serve.mjs'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  try {
    await new Promise<void>((ok, fail) => {
      child.stdout.on('data', (d: Buffer) => {
        if (d.toString().includes('harness:')) ok()
      })
      child.once('exit', code => fail(new Error(`harness exited early (${code})`)))
    })
    assert.equal(await get(port, '/%E0%A4%A'), 400)
    assert.equal(child.exitCode, null)
    assert.equal(await get(port, '/index.html'), 200)
  } finally {
    child.kill()
  }
})
