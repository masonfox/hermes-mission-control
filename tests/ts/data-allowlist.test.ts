// DONE MEANS 6 evidence: rendering and refreshing the page reads only the allow-listed sources and makes no write
// and no model call; every write function performs exactly its one allow-listed call.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildPage } from '../../src/core/page-model.ts'
import { createActions, WRITE_METHODS } from '../../src/data/actions.ts'
import type { HostLike, RestLike, Route } from '../../src/data/host.ts'
import { createDataSource, FALLBACK_PROFILES, READ_METHODS } from '../../src/data/source.ts'
import { readJson } from './helpers.ts'
import { runPlugin } from './plugin-run.ts'

interface Call {
  kind: 'rpc' | 'rest'
  name: string
  method?: string
  params?: unknown
  route?: Route
  options?: unknown
}

const NOW_S = 1796160000

function fakes(opts: { routes?: boolean; failProfile?: string; transcript?: boolean } = {}) {
  const calls: Call[] = []
  const host: HostLike = {
    requestProfile: async <T>(
      route: Route,
      method: string,
      params?: Record<string, unknown>,
      _timeout?: number,
      options?: unknown
    ) => {
      calls.push({ kind: 'rpc', name: method, params, route, options })
      const profile = typeof route === 'string' ? route : route.profile
      if (profile === opts.failProfile) throw new Error('gateway down')
      const sid = (params?.session_id as string | undefined) ?? ''
      const results: Record<string, unknown> = {
        'inbox.list': {
          items: [
            {
              session_id: `${profile}_r1`,
              job_id: 'j1',
              job_name: `${profile} report`,
              delivered_at: NOW_S - 600,
              preview: 'preview',
              unread: true,
              running: false
            }
          ],
          unread_count: 1
        },
        'session.active_list': {
          sessions: [
            {
              id: `${profile}_w1`,
              title: 'Waiting one',
              source: 'desktop',
              status: 'waiting',
              last_active: NOW_S - 60
            },
            { id: `${profile}_w2`, title: 'Working', source: 'desktop', status: 'working', last_active: NOW_S - 60 }
          ]
        },
        'approval.pending': {
          approvals: sid.endsWith('_w1')
            ? [{ request_id: 'req', command: 'ls', description: 'd', choices: ['once'] }]
            : []
        },
        'runtime.describe': { capabilities: opts.transcript === false ? [] : ['session-transcript-v1'] },
        'session.transcript': {
          session_id: sid,
          rows: [
            { role: 'assistant', text: 'The full report.' },
            { role: 'user', text: 'cron prompt' }
          ]
        }
      }
      if (!(method in results)) return {} as T
      return results[method] as T
    }
  }
  if (opts.routes !== false) {
    host.profileRoutes = async () => {
      calls.push({ kind: 'rpc', name: 'profileRoutes' })
      return ['default', 'ops', 'dev', 'librarian'].map(p => ({
        profile: p,
        targetProfile: p,
        connectionId: 'local',
        mode: 'local'
      }))
    }
  }
  const rest: RestLike = async <T>(path: string, o?: { method?: string; body?: unknown }) => {
    const method = o?.method ?? 'GET'
    calls.push({ kind: 'rest', name: `${method} ${path}`, params: o?.body })
    if (method === 'GET' && path === '/summary') return readJson('tests/fixtures/summary.sample.json') as T
    if (method === 'GET' && path === '/state') return readJson('tests/fixtures/state.sample.json') as T
    if (method === 'PUT' && path === '/state') return readJson('tests/fixtures/state.sample.json') as T
    return { ok: true } as T
  }
  return { host, rest, calls }
}

const MODELISH =
  /llm|chat|completion|model|generate|embed|prompt\.|session\.resume|session\.events|\.respond|inbox\.read/i
const READ_SET = new Set<string>([
  'inbox.list',
  'session.active_list',
  'approval.pending',
  'profileRoutes',
  'GET /summary',
  'GET /state'
])

async function refreshAndRender(ds: ReturnType<typeof createDataSource>) {
  const [summary, state, gateway] = await Promise.all([ds.loadSummary(), ds.loadState(), ds.loadGateway()])
  return buildPage({ now: NOW_S, summary, state, gateway, lastVisitAt: null, filter: { bot: null, query: '' } })
}

test('ten full refreshes read only the allow-listed sources: zero writes, zero model calls during render', async () => {
  const f = fakes()
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => NOW_S * 1000 })
  for (let i = 0; i < 10; i++) {
    const m = await refreshAndRender(ds)
    assert.ok(m.needsYou.length > 0)
  }
  const names = new Set(f.calls.map(c => c.name))
  for (const n of names) assert.ok(READ_SET.has(n), `unexpected call during refresh: ${n}`)
  for (const c of f.calls) assert.doesNotMatch(c.name, MODELISH, c.name)
  assert.ok(!f.calls.some(c => c.kind === 'rest' && !c.name.startsWith('GET ')), 'a REST write happened')
  // transcript/describe only when a report is opened.
  assert.ok(!names.has('session.transcript') && !names.has('runtime.describe'))
  // Polling covered every profile, every time; approval.pending only for waiting rows.
  assert.equal(f.calls.filter(c => c.name === 'inbox.list').length, 40)
  assert.equal(f.calls.filter(c => c.name === 'approval.pending').length, 40)
  for (const c of f.calls.filter(c => c.name === 'approval.pending')) {
    assert.match(String((c.params as { session_id: string }).session_id), /_w1$/)
  }
  assert.deepEqual(f.calls.find(c => c.name === 'inbox.list')?.params, { limit: 50 })
  // Reads never claim the foreground spawn slot.
  for (const c of f.calls.filter(c => c.kind === 'rpc' && c.name !== 'profileRoutes'))
    assert.equal(c.options, undefined)
  // Every read method used is in the published read list.
  for (const n of names)
    if (!n.includes(' ') && n !== 'profileRoutes') assert.ok((READ_METHODS as readonly string[]).includes(n))
})

test('opening a report reads its transcript (describe once per profile, cached) and nothing else', async () => {
  const f = fakes()
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => NOW_S * 1000 })
  await refreshAndRender(ds)
  f.calls.length = 0
  assert.equal(await ds.loadReportText('default', 'default_r1'), 'The full report.')
  assert.equal(await ds.loadReportText('default', 'default_r1'), 'The full report.')
  // The full call log (any transport): an extra REST read or write would show up here.
  assert.deepEqual(
    f.calls.map(c => `${c.kind} ${c.name}`),
    ['rpc runtime.describe', 'rpc session.transcript', 'rpc session.transcript']
  )
  const t = f.calls.find(c => c.name === 'session.transcript')
  assert.deepEqual(t?.params, { session_id: 'default_r1', order: 'latest', limit: 10 })
})

test('without session-transcript-v1 the report falls back to the preview (no transcript call)', async () => {
  const f = fakes({ transcript: false })
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => NOW_S * 1000 })
  assert.equal(await ds.loadReportText('ops', 'ops_r1'), null)
  assert.ok(!f.calls.some(c => c.name === 'session.transcript'))
})

test('no profileRoutes: falls back to the four bot names through requestProfile(name, ...)', async () => {
  const f = fakes({ routes: false })
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => NOW_S * 1000 })
  const g = await ds.loadGateway()
  assert.deepEqual(
    g.profiles.map(p => p.profile),
    [...FALLBACK_PROFILES]
  )
  assert.ok(f.calls.filter(c => c.name === 'inbox.list').every(c => typeof c.route === 'string'))
})

test('an unreachable profile is a labeled gap: unavailable with last good time, its reports omitted', async () => {
  let now = NOW_S * 1000
  let fail: string | undefined
  const f = fakes()
  const base = f.host.requestProfile
  f.host.requestProfile = (route, method, params, timeout, options) => {
    const p = typeof route === 'string' ? route : route.profile
    if (p === fail) return Promise.reject(new Error('down'))
    return base(route, method, params, timeout, options)
  }
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => now })
  await ds.loadGateway()
  fail = 'librarian'
  now += 120_000
  const [summary, state, gateway] = await Promise.all([ds.loadSummary(), ds.loadState(), ds.loadGateway()])
  const lib = gateway.profiles.find(p => p.profile === 'librarian')
  assert.equal(lib?.ok, false)
  assert.equal(lib?.lastGoodAt, NOW_S)
  assert.deepEqual(lib?.reports, [])
  const m = buildPage({
    now: NOW_S + 120,
    summary,
    state,
    gateway,
    lastVisitAt: null,
    filter: { bot: null, query: '' }
  })
  assert.match(m.headline, /^Can't reach librarian/)
  assert.ok(!m.reports.some(r => r.bot === 'librarian'))
  assert.match(m.bots.find(b => b.bot === 'librarian')?.unavailable ?? '', /^unavailable · last good data/)
  assert.ok(m.reportsGaps.some(g => g.startsWith("Can't reach librarian")))
  // The board totals are still shown but labeled as not complete while a source is missing.
  assert.match(m.totals ?? '', / · Counts may be incomplete\.$/)
  const healthy = buildPage({
    now: NOW_S + 120,
    summary,
    state,
    gateway: { ...gateway, profiles: gateway.profiles.filter(p => p.ok) },
    lastVisitAt: null,
    filter: { bot: null, query: '' }
  })
  assert.ok(healthy.totals !== null)
  assert.doesNotMatch(healthy.totals, /incomplete/)
})

test('the board gap shows the last successful board read, not the last failed one', async () => {
  let now = NOW_S * 1000
  let boardOk = true
  const rest: RestLike = async <T>(path: string) => {
    const s = readJson('tests/fixtures/summary.sample.json') as { kanban: unknown }
    if (path === '/summary' && !boardOk) s.kanban = { ok: false, error: 'database is locked' }
    return s as T
  }
  const ds = createDataSource({ host: fakes().host, rest, clock: () => now })
  await ds.loadSummary()
  boardOk = false
  now += 3 * 3600_000
  await ds.loadSummary()
  now += 3600_000
  const summary = await ds.loadSummary()
  assert.equal(summary.kanbanLastGoodAt, NOW_S)
  const m = buildPage({
    now: NOW_S + 4 * 3600,
    tz: 'UTC',
    summary,
    state: null,
    gateway: null,
    lastVisitAt: null,
    filter: { bot: null, query: '' }
  })
  assert.equal(m.inFlightGap, "Can't reach the board · last good data Tue 9:20 PM")
})

test('a failing backend is a labeled gap, never fabricated counts', async () => {
  const f = fakes()
  const rest: RestLike = async (path: string) => {
    f.calls.push({ kind: 'rest', name: `GET ${path}` })
    throw new Error('502')
  }
  const ds = createDataSource({ host: f.host, rest, clock: () => NOW_S * 1000 })
  const [summary, state, gateway] = await Promise.all([ds.loadSummary(), ds.loadState(), ds.loadGateway()])
  assert.equal(summary.ok, false)
  const m = buildPage({ now: NOW_S, summary, state, gateway, lastVisitAt: null, filter: { bot: null, query: '' } })
  assert.equal(m.totals, null)
  assert.match(m.headline, /the board/)
  assert.doesNotMatch(m.headline, /^Nothing needs you/)
  assert.equal(m.savedStateLabel, 'saved state unreadable')
})

test('clarify events add the question to the waiting item; settled forgets it', async () => {
  const f = fakes()
  const base = f.host.requestProfile
  f.host.requestProfile = (route, method, params, timeout, options) =>
    method === 'approval.pending'
      ? Promise.resolve({ approvals: [] } as never)
      : base(route, method, params, timeout, options)
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => NOW_S * 1000 })
  ds.noteEvent('clarify.request', {
    session_id: 'ops_w1',
    payload: { kind: 'clarify', prompt_id: 'p1', question: 'Which disk?', choices: [] }
  })
  let g = await ds.loadGateway()
  assert.equal(g.profiles.find(p => p.profile === 'ops')?.waiting[0]?.clarify?.question, 'Which disk?')
  ds.noteEvent('clarify.settled', { session_id: 'ops_w1', payload: { prompt_id: 'p1' } })
  g = await ds.loadGateway()
  assert.equal(g.profiles.find(p => p.profile === 'ops')?.waiting[0]?.clarify, null)
})

test('each write function calls exactly its one allow-listed method', async () => {
  const f = fakes()
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => NOW_S * 1000 })
  await ds.loadGateway()
  const a = createActions({ host: f.host, rest: f.rest, routeFor: ds.routeFor })
  const only = async (run: () => Promise<unknown>, expect: Omit<Call, 'route'>) => {
    f.calls.length = 0
    await run()
    assert.equal(f.calls.length, 1, `${expect.name}: ${f.calls.map(c => c.name).join(', ')}`)
    const c = f.calls[0] as Call
    assert.equal(c.name, expect.name)
    assert.deepEqual(c.params, expect.params)
    if (expect.options !== undefined) assert.deepEqual(c.options, expect.options)
  }
  const fg = { spawnPriority: 'foreground' }
  await only(() => a.respondApproval('ops', 's1', 'req', 'once'), {
    kind: 'rpc',
    name: 'approval.respond',
    params: { session_id: 's1', prompt_id: 'req', choice: 'once' },
    options: fg
  })
  await only(() => a.respondApproval('ops', 's1', 'req', 'deny'), {
    kind: 'rpc',
    name: 'approval.respond',
    params: { session_id: 's1', prompt_id: 'req', choice: 'deny' },
    options: fg
  })
  await only(() => a.setRead('default', 'r1', true), {
    kind: 'rpc',
    name: 'inbox.read',
    params: { session_id: 'r1', read: true },
    options: fg
  })
  await only(() => a.setRead('default', 'r1', false), {
    kind: 'rpc',
    name: 'inbox.read',
    params: { session_id: 'r1', read: false },
    options: fg
  })
  await only(() => a.submitReply('default', { session_id: 'r1', running: false }, ' dig into item 3 ', 'uuid-1'), {
    kind: 'rpc',
    name: 'prompt.submit',
    params: { session_id: 'r1', text: 'dig into item 3', submission_id: 'uuid-1' },
    options: fg
  })
  await only(() => a.putState({ op: 'snooze', key: 'card:t_1', until: NOW_S + 3600 }), {
    kind: 'rest',
    name: 'PUT /state',
    params: { op: 'snooze', key: 'card:t_1', until: NOW_S + 3600 }
  })
  await only(() => a.answerCard('t_1', { event_id: 4, decision: 'keep-both', label: 'Keep both' }), {
    kind: 'rest',
    name: 'POST /cards/t_1/answer',
    params: { event_id: 4, decision: 'keep-both', label: 'Keep both' }
  })
  await only(() => a.replyCard('t_1', { event_id: 4, text: 'hi' }), {
    kind: 'rest',
    name: 'POST /cards/t_1/reply',
    params: { event_id: 4, text: 'hi' }
  })
  await only(() => a.reviewCard('t_1', { event_id: 5, action: 'accept' }), {
    kind: 'rest',
    name: 'POST /cards/t_1/review',
    params: { event_id: 5, action: 'accept' }
  })
  await only(() => a.resumeCard('t_1', { event_id: 4, text: 'go' }), {
    kind: 'rest',
    name: 'POST /cards/t_1/resume',
    params: { event_id: 4, text: 'go' }
  })
  await only(() => a.resumeCard('t_1', { event_id: 4 }), {
    kind: 'rest',
    name: 'POST /cards/t_1/resume',
    params: { event_id: 4 }
  })
  // prompt.submit is refused (no call) while the run is still going or text is empty.
  f.calls.length = 0
  await assert.rejects(a.submitReply('default', { session_id: 'r1', running: true }, 'x', 'u'))
  await assert.rejects(a.submitReply('default', { session_id: 'r1', running: false }, '   ', 'u'))
  assert.equal(f.calls.length, 0)
  // Writes use the route object from profileRoutes when one exists.
  await a.setRead('ops', 'r1', true)
  assert.equal(typeof f.calls[0]?.route, 'object')
  assert.deepEqual([...WRITE_METHODS].sort(), ['approval.respond', 'inbox.read', 'prompt.submit'])
})

/** Every write the plugin may cause (mission-control-data-access "Allow-listed write actions only"). */
const ALLOWED_WRITES = [
  'answerCard',
  'putState',
  'replyCard',
  'respondApproval',
  'resumeCard',
  'reviewCard',
  'setRead',
  'submitReply'
]
const ALLOWED_CARD_ROUTES = ['answer', 'reply', 'resume', 'review']

test('no write outside the allow-list: the action set and the card routes are exactly the listed ones', () => {
  const f = fakes()
  const a = createActions({ host: f.host, rest: f.rest, routeFor: r => r })
  assert.deepEqual(Object.keys(a).sort(), ALLOWED_WRITES)
  const src = readFileSync('src/data/actions.ts', 'utf8')
  const routes = [...src.matchAll(/card\(id, '([a-z-]+)'\)/g)].map(m => m[1]).sort()
  assert.deepEqual(routes, ALLOWED_CARD_ROUTES)
  // complete, archive and block are never reachable from the page.
  for (const verb of ['complete', 'archive', 'block', 'delete']) {
    assert.ok(!routes.includes(verb), verb)
  }
})

test('the data layer and UI never name a forbidden gateway method or the raw bridge', () => {
  const files = [
    ...readdirSync('src/data').map(f => `src/data/${f}`),
    ...readdirSync('src/ui').map(f => `src/ui/${f}`),
    'src/plugin.tsx'
  ]
  for (const f of files) {
    const src = readFileSync(f, 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '')
    assert.doesNotMatch(src, /'session\.resume'|'session\.events\.since'|'clarify\.respond'/, f)
    assert.doesNotMatch(src, /hermesDesktop|eval\(|new Function|import\(|querySelector/, f)
    // The one scoped <style> element (design D4: ::placeholder and the field's focus state cannot be inline) lives
    // in page-style.tsx; it uses theme variables only (checked by the hard-coded-color rule below).
    if (f !== 'src/ui/page-style.tsx') assert.doesNotMatch(src, /<style/, f)
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/, `${f}: hard-coded color`)
    assert.doesNotMatch(src, /\bsurface\s*:/, f)
  }
  // Only the SDK, React, `marked` (the report markdown lexer, bundled by esbuild; render-report-markdown) and own
  // sources are imported.
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(/from '([^']+)'/g)) {
      const spec = m[1] ?? ''
      assert.ok(
        spec.startsWith('.') ||
          spec === '@hermes/plugin-sdk' ||
          spec === 'react' ||
          spec === 'react/jsx-runtime' ||
          (spec === 'marked' && f === 'src/ui/markdown.tsx'),
        `${f} imports ${spec}`
      )
    }
  }
  // The data layer holds no SDK value import (types only), so it runs in node with fakes.
  for (const f of readdirSync('src/data')) {
    const src = readFileSync(`src/data/${f}`, 'utf8')
    assert.doesNotMatch(src, /^import \{[^}]*\} from '@hermes\/plugin-sdk'/m, f)
  }
})

test('two connections with the same profile name: each row is written and read back through its own route', async () => {
  const f = fakes()
  f.host.profileRoutes = async () => [
    { profile: 'ops', targetProfile: 'ops', connectionId: 'local', mode: 'local' },
    { profile: 'ops', targetProfile: 'ops', connectionId: 'remote-1', mode: 'remote' }
  ]
  const base = f.host.requestProfile
  f.host.requestProfile = (route, method, params, timeout, options) => {
    const conn = typeof route === 'string' ? 'name' : route.connectionId
    if (method === 'inbox.list') {
      return Promise.resolve({
        items: [{ session_id: `r_${conn}`, job_id: 'j', job_name: 'n', delivered_at: NOW_S, unread: true }]
      } as never)
    }
    if (method === 'session.active_list') {
      return Promise.resolve({ sessions: [{ id: `w_${conn}`, status: 'waiting', last_active: NOW_S }] } as never)
    }
    return base(route, method, params, timeout, options)
  }
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => NOW_S * 1000 })
  const a = createActions({ host: f.host, rest: f.rest, routeFor: ds.routeFor })
  const g = await ds.loadGateway()
  const second = g.profiles[1]
  const r = second?.reports[0]
  const w = second?.waiting[0]
  assert.equal(r?.session_id, 'r_remote-1')
  const connOf = (c: Call | undefined) => (typeof c?.route === 'string' ? 'name' : c?.route?.connectionId)
  f.calls.length = 0
  await a.setRead(r?.route ?? 'ops', 'r_remote-1', true)
  await a.submitReply(r?.route ?? 'ops', { session_id: 'r_remote-1', running: false }, 'go on', 'u1')
  await a.respondApproval(w?.route ?? 'ops', 'w_remote-1', 'req', 'once')
  assert.equal(await ds.loadReportText(r?.route ?? 'ops', 'r_remote-1'), 'The full report.')
  assert.deepEqual(
    f.calls.map(c => `${c.name}@${connOf(c)}`),
    [
      'inbox.read@remote-1',
      'prompt.submit@remote-1',
      'approval.respond@remote-1',
      'runtime.describe@remote-1',
      'session.transcript@remote-1'
    ]
  )
})

test('a required profile missing from a nonempty route inventory is shown unavailable with its last good time', async () => {
  let now = NOW_S * 1000
  let listed = ['default', 'ops', 'dev', 'librarian']
  const f = fakes()
  f.host.profileRoutes = async () =>
    listed.map(p => ({ profile: p, targetProfile: p, connectionId: 'local', mode: 'local' }))
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => now })
  await ds.loadGateway()
  listed = ['default', 'ops', 'dev']
  now += 120_000 // past the route-list cache
  const gateway = await ds.loadGateway()
  const lib = gateway.profiles.find(p => p.profile === 'librarian')
  assert.equal(lib?.ok, false)
  assert.equal(lib?.lastGoodAt, NOW_S)
  const m = buildPage({
    now: NOW_S + 120,
    summary: null,
    state: null,
    gateway,
    lastVisitAt: null,
    filter: { bot: null, query: '' }
  })
  assert.match(m.bots.find(b => b.bot === 'librarian')?.unavailable ?? '', /^unavailable · last good data/)
  assert.ok(m.reportsGaps.some(g => g.startsWith("Can't reach librarian")))
  // No extra profiles: exactly the four, each once.
  assert.deepEqual(gateway.profiles.map(p => p.profile).sort(), ['default', 'dev', 'librarian', 'ops'])
})

test('malformed gateway responses and failed approval lookups are gaps, never healthy empty data', async () => {
  let now = NOW_S * 1000
  let mode: 'ok' | 'bad' = 'ok'
  const f = fakes()
  const base = f.host.requestProfile
  f.host.requestProfile = (route, method, params, timeout, options) => {
    const p = typeof route === 'string' ? route : route.profile
    if (mode === 'bad' && p === 'ops' && method === 'inbox.list') return Promise.resolve({ items: null } as never)
    if (mode === 'bad' && p === 'dev' && method === 'approval.pending') return Promise.reject(new Error('timeout'))
    if (mode === 'bad' && p === 'librarian' && method === 'inbox.list') {
      return base(route, method, params, timeout, options).then(
        r => ({ items: [...(r as { items: unknown[] }).items, { session_id: 42 }] }) as never
      )
    }
    return base(route, method, params, timeout, options)
  }
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => now })
  await ds.loadGateway()
  mode = 'bad'
  now += 120_000
  const gateway = await ds.loadGateway()
  const by = (p: string) => gateway.profiles.find(x => x.profile === p)
  // {items: null}: a gap with the older last-good time, not an empty healthy inbox.
  assert.equal(by('ops')?.ok, false)
  assert.equal(by('ops')?.lastGoodAt, NOW_S)
  // A rejected approval.pending: a gap, and the waiting session is not turned into a fabricated Clarify item.
  assert.equal(by('dev')?.ok, false)
  assert.equal(by('dev')?.waiting[0]?.approvals, null)
  // Dropped rows: the valid rows are kept, the profile is labeled.
  assert.equal(by('librarian')?.ok, false)
  assert.equal(by('librarian')?.reports.length, 1)
  const m = buildPage({
    now: NOW_S + 120,
    summary: null,
    state: null,
    gateway,
    lastVisitAt: null,
    filter: { bot: null, query: '' }
  })
  assert.ok(!m.needsYou.some(i => i.bot === 'dev'))
  assert.ok(m.needsYouGaps.some(g => g.startsWith("Can't reach dev")))
  assert.ok(m.reports.some(r => r.bot === 'librarian'))
  assert.ok(m.reportsGaps.some(g => g.startsWith("Can't reach ops")))
  assert.doesNotMatch(m.headline, /^Nothing needs you/)
})

test('the real plugin entry points (background badge refresh, events, page mount and refetch) read only the allow-list', async () => {
  const f = fakes()
  const run = await runPlugin({
    requestProfile: (route, method, params) => f.host.requestProfile(route as Route, method, params),
    rest: (path, o) => f.rest(path, o),
    profileRoutes: async () => ((await f.host.profileRoutes?.()) ?? []) as unknown[]
  })
  // Closed page: the first and a later background refresh.
  await run.advance(2_000)
  await run.advance(60_000)
  // Open the page (its own queries), then gateway events and explicit refetches of every query.
  const page = run.mountPage()
  await run.flush()
  for (const type of ['sessions.changed', 'approval.request', 'clarify.request', 'cron.changed']) {
    run.emit(type, { session_id: 'ops_w1', payload: {} })
  }
  await run.advance(3_000)
  for (let i = 0; i < 5; i++) {
    await run.queryClient.invalidateQueries()
    await run.flush()
  }
  assert.ok(run.R.allNodes(page.tree()).length > 0)
  const names = new Set(run.calls.map(c => c.name))
  for (const n of ['GET /summary', 'GET /state', 'inbox.list', 'session.active_list', 'approval.pending'])
    assert.ok(names.has(n), `never read ${n}`)
  for (const n of names) assert.ok(READ_SET.has(n), `unexpected call while mounting/refreshing: ${n}`)
  for (const c of run.calls) assert.doesNotMatch(c.name, MODELISH, c.name)
  assert.ok(!run.calls.some(c => c.kind === 'rest' && !c.name.startsWith('GET ')), 'a REST write happened')
  page.unmount()
})

test('dropped session rows are a gap; a wholly dropped approval list stays unknown (no fabricated Clarify)', async () => {
  let now = NOW_S * 1000
  let mode: 'ok' | 'bad' = 'ok'
  const f = fakes()
  const base = f.host.requestProfile
  f.host.requestProfile = (route, method, params, timeout, options) => {
    const p = typeof route === 'string' ? route : route.profile
    if (mode === 'bad' && p === 'ops' && method === 'session.active_list') {
      return Promise.resolve({ sessions: [{ id: 42, status: 'waiting' }] } as never)
    }
    if (mode === 'bad' && p === 'default' && method === 'session.active_list') {
      return Promise.resolve({ sessions: [{ id: 'default_s', status: 'sleeping' }] } as never)
    }
    if (mode === 'bad' && p === 'dev' && method === 'approval.pending') {
      return Promise.resolve({ approvals: [{}] } as never)
    }
    if (mode === 'bad' && p === 'librarian' && method === 'approval.pending') {
      return base(route, method, params, timeout, options).then(
        r => ({ approvals: [...(r as { approvals: unknown[] }).approvals, {}] }) as never
      )
    }
    return base(route, method, params, timeout, options)
  }
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => now })
  await ds.loadGateway()
  mode = 'bad'
  now += 120_000
  const gateway = await ds.loadGateway()
  const by = (p: string) => gateway.profiles.find(x => x.profile === p)
  // A malformed session row is a gap with the older last-good time, not a healthy empty waiting list.
  assert.equal(by('ops')?.ok, false)
  assert.equal(by('ops')?.lastGoodAt, NOW_S)
  // A nonempty approval list with no usable row: unknown, never a confirmed empty list.
  assert.equal(by('dev')?.ok, false)
  assert.equal(by('dev')?.waiting[0]?.approvals, null)
  // A partial drop keeps the valid approval.
  assert.equal(by('librarian')?.ok, false)
  assert.equal(by('librarian')?.waiting[0]?.approvals?.length, 1)
  // An unsupported status is not malformed: still healthy.
  assert.equal(by('default')?.ok, true)
  const m = buildPage({
    now: NOW_S + 120,
    summary: null,
    state: null,
    gateway,
    lastVisitAt: null,
    filter: { bot: null, query: '' }
  })
  assert.ok(!m.needsYou.some(i => i.bot === 'dev'))
})

test('a session row with a valid id but a missing or non-string status is a gap, not a healthy empty list', async () => {
  let now = NOW_S * 1000
  let mode: 'ok' | 'bad' = 'ok'
  const f = fakes()
  const base = f.host.requestProfile
  f.host.requestProfile = (route, method, params, timeout, options) => {
    const p = typeof route === 'string' ? route : route.profile
    if (mode === 'bad' && method === 'session.active_list') {
      if (p === 'ops') return Promise.resolve({ sessions: [{ id: 'ops_s' }] } as never)
      if (p === 'dev') return Promise.resolve({ sessions: [{ id: 'dev_s', status: 42 }] } as never)
    }
    return base(route, method, params, timeout, options)
  }
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => now })
  await ds.loadGateway()
  mode = 'bad'
  now += 120_000
  const gateway = await ds.loadGateway()
  for (const p of ['ops', 'dev']) {
    const snap = gateway.profiles.find(x => x.profile === p)
    assert.equal(snap?.ok, false, `${p} must be a gap`)
    assert.equal(snap?.lastGoodAt, NOW_S, `${p} must keep its older last-good time`)
  }
})

test('an authoritative empty route inventory shows the four profiles unavailable; no discovery uses the fallback names', async () => {
  const f = fakes()
  f.host.profileRoutes = async () => {
    f.calls.push({ kind: 'rpc', name: 'profileRoutes' })
    return []
  }
  const ds = createDataSource({ host: f.host, rest: f.rest, clock: () => NOW_S * 1000 })
  const gateway = await ds.loadGateway()
  assert.deepEqual(gateway.profiles.map(p => [p.profile, p.ok, p.error]).sort(), [
    ['default', false, 'no route'],
    ['dev', false, 'no route'],
    ['librarian', false, 'no route'],
    ['ops', false, 'no route']
  ])
  assert.ok(!f.calls.some(c => c.name === 'inbox.list'))
  await ds.loadGateway() // the empty inventory is cached like any other
  assert.equal(f.calls.filter(c => c.name === 'profileRoutes').length, 1)

  const legacy = fakes({ routes: false })
  const old = await createDataSource({ host: legacy.host, rest: legacy.rest, clock: () => NOW_S * 1000 }).loadGateway()
  assert.ok(old.profiles.every(p => p.ok))
  assert.deepEqual(old.profiles.map(p => p.profile).sort(), ['default', 'dev', 'librarian', 'ops'])
})
