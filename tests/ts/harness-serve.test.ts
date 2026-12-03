import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { guardStateResponse, guardSummary } from '../../src/core/guards.ts'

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

// ── Harness scenarios (task 7.2): every scenario's summary passes the real guards with nothing dropped ──

type Scenario = { summary: unknown; state: unknown }
type Fixtures = { scenario: (name: string, now: number, extras?: { liveAskReason?: string | null }) => Scenario }

const LIVE_REASON = readFileSync('tests/ts/fixtures/ask-block/t_4853ea09.reason.txt', 'utf8')
// A string specifier keeps tsc from resolving the untyped browser module.
const fixturesUrl = pathToFileURL('scripts/harness/fixtures.js').href
const loadFixtures = async () => (await import(fixturesUrl)) as Fixtures
const NOW = Math.floor(new Date(2026, 11, 3, 11, 30).getTime() / 1000)

for (const name of ['busy', 'healthy', 'degraded', 'frame1', 'frame3', 'live-fallback']) {
  test(`harness scenario ${name}: the summary and state pass the guards with nothing dropped`, async () => {
    const { scenario } = await loadFixtures()
    const s = scenario(name, NOW, { liveAskReason: LIVE_REASON })
    const summary = guardSummary(s.summary)
    assert.ok(summary.value, 'summary is recognised')
    assert.equal(summary.dropped, 0)
    assert.equal(summary.value.kanban.ok, true)
    const state = guardStateResponse(s.state)
    if (name === 'degraded') {
      assert.equal(state.value.ok, false)
      assert.equal(state.value.label, 'saved state unreadable')
    } else {
      assert.equal(state.dropped, 0)
      assert.equal(state.value.ok, true)
      // Every healthy scenario's last visit is 07:02 on the fixed day (NOW is 11:30).
      assert.equal(state.value.state.last_visit_at, Math.floor(new Date(2026, 11, 3, 7, 2).getTime() / 1000))
    }
    for (const c of summary.value.kanban.cards) assert.equal(typeof c.open_parents, 'number')
  })
}

test('frame1 carries the round-2 sample items verbatim, one with an open parent', async () => {
  const { scenario } = await loadFixtures()
  const cards = guardSummary(scenario('frame1', NOW).summary).value?.kanban.cards ?? []
  assert.deepEqual(
    cards.map(c => [c.id, c.assignee, c.status]),
    [
      ['t_c5270358', 'librarian', 'blocked'],
      ['t_3b3fb006', 'librarian', 'blocked'],
      ['t_01c3db15', 'librarian', 'blocked'],
      ['t_5d2a9f17', 'dev', 'review']
    ]
  )
  assert.deepEqual(
    cards.filter(c => c.open_parents > 0).map(c => c.id),
    ['t_01c3db15']
  )
  assert.equal(guardSummary(scenario('frame3', NOW).summary).value?.kanban.cards.length, 0)
})

test('live-fallback: t_4853ea09 has a null reason and the second card carries the event-3061 ask verbatim', async () => {
  const { scenario } = await loadFixtures()
  const cards = guardSummary(scenario('live-fallback', NOW, { liveAskReason: LIVE_REASON }).summary).value?.kanban.cards
  assert.equal(cards?.find(c => c.id === 't_4853ea09')?.reason, null)
  assert.equal(cards?.find(c => c.id === 't_4853e306')?.reason, LIVE_REASON)
})

test('the harness server serves React from node_modules and the ask-block fixture (no CDN)', async () => {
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
    for (const path of ['/vendor/react.js', '/vendor/jsx-runtime.js', '/vendor/react-dom-client.js'])
      assert.equal(await get(port, path), 200, path)
    assert.equal(await get(port, '/fixtures/ask-block/t_4853ea09.reason.txt'), 200)
    assert.equal(await get(port, '/fixtures/ask-block/..%2F..%2Fhelpers.ts'), 404)
    assert.equal(readFileSync('scripts/harness/index.html', 'utf8').includes('esm.sh'), false)
  } finally {
    child.kill()
  }
})
