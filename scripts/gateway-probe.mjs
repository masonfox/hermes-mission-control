// Read-only probe of the local canonical Hermes gateway (hermes-gateway-v1).
// Handshake per hermes_cli/gateway_client.py: gateway_ws_target() (lines 43-49) and connect_gateway()
// (lines 334-433): dial <api_origin>/api/ws with subprotocols
// ["hermes-gateway-v1", "hermes-gateway-ticket.<ticket>"], require the echoed subprotocol to be
// "hermes-gateway-v1", then send plain JSON-RPC 2.0 frames {jsonrpc, id, method, params} (rpc(), line 248).
// The ticket comes from `hermes gateway attach --json` (hermes_cli/gateway_runtime_cli.py:51-89), which
// prints {url, protocol, protocols, ticket}; it is single-use and expires 30 s after minting.
// Privacy: prints field names / types / counts only. Never prints the ticket, ids, titles or text.
import { execFileSync } from 'node:child_process'

// Usage: node scripts/gateway-probe.mjs   (HERMES_EXE overrides the hermes executable; default: hermes on PATH)
const HERMES = process.env.HERMES_EXE || 'hermes'
const ALLOWED = new Set([
  'runtime.describe',
  'session.active_list',
  'inbox.list',
  'session.list',
  'approval.pending',
  'session.transcript'
])

function shape(v, depth = 0) {
  if (v === null) return 'null'
  if (Array.isArray(v)) return v.length ? [`array(${v.length})`, shape(v[0], depth + 1)] : 'array(0)'
  if (typeof v === 'object') {
    if (depth > 3) return 'object'
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map(k => [k, shape(v[k], depth + 1)])
    )
  }
  return typeof v
}

const raw = execFileSync(HERMES, ['gateway', 'attach', '--json'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe']
})
const attach = JSON.parse(raw.trim().split(/\r?\n/).filter(Boolean).at(-1))
if (!attach.ticket || !attach.url) {
  console.log('attach failed; keys:', Object.keys(attach))
  process.exit(1)
}
console.log(
  'attach reply keys:',
  Object.keys(attach).sort().join(','),
  '| protocol:',
  attach.protocol,
  '| url host:',
  new URL(attach.url).host,
  '| path:',
  new URL(attach.url).pathname
)

const protocols = attach.protocols ?? ['hermes-gateway-v1', `hermes-gateway-ticket.${attach.ticket}`]
const ws = new WebSocket(attach.url, protocols)
const pending = new Map()
let nextId = 0
const events = []

ws.addEventListener('message', ev => {
  const frame = JSON.parse(ev.data)
  if (frame.id != null && pending.has(frame.id)) {
    pending.get(frame.id)(frame)
    pending.delete(frame.id)
  } else if (frame.method === 'event')
    events.push({ type: frame.params?.type, payloadKeys: Object.keys(frame.params?.payload ?? {}).sort() })
  else events.push({ unsolicited: frame.method ?? 'response?' })
})

function rpc(method, params = {}) {
  if (!ALLOWED.has(method)) throw new Error(`blocked non-allowlisted method ${method}`)
  const id = ++nextId
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      pending.delete(id)
      reject(new Error(`timeout ${method}`))
    }, 30000)
    pending.set(id, frame => {
      clearTimeout(t)
      resolve(frame)
    })
    ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }))
  })
}

function report(label, frame) {
  if (frame.error)
    console.log(
      `${label}: ERROR code=${frame.error.code} message=${frame.error.message} reason=${frame.error.data?.reason ?? ''}`
    )
  else console.log(`${label}: OK shape=${JSON.stringify(shape(frame.result))}`)
}

await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true })
  ws.addEventListener('error', e => reject(new Error(`ws error ${e.message ?? ''}`)), { once: true })
})
console.log(
  'connected; negotiated subprotocol =',
  ws.protocol,
  ws.protocol === 'hermes-gateway-v1' ? '(OK)' : '(MISMATCH)'
)
if (ws.protocol !== 'hermes-gateway-v1') {
  ws.close(1000)
  process.exit(1)
}

const tally = (list, keyOf) => {
  const m = {}
  for (const x of list) {
    const k = keyOf(x)
    m[k] = (m[k] ?? 0) + 1
  }
  return m
}
const liveIds = r => new Set((r.result?.sessions ?? []).map(s => s.id))
const statusCounts = r => tally(r.result?.sessions ?? [], s => s.status)
const sourceCounts = r => tally(r.result?.sessions ?? [], s => s.source ?? 'null')

try {
  const describe = await rpc('runtime.describe', {})
  report('runtime.describe', describe)
  const caps = describe.result?.capabilities ?? []
  console.log(
    '  capabilities count:',
    caps.length,
    '| session-transcript-v1 present:',
    caps.includes('session-transcript-v1'),
    '| clarify-batch-v1:',
    caps.includes('clarify-batch-v1')
  )

  const before = await rpc('session.active_list', {})
  report('session.active_list (before)', before)
  console.log(
    '  count:',
    before.result?.sessions?.length,
    '| by status:',
    JSON.stringify(statusCounts(before)),
    '| by source:',
    JSON.stringify(sourceCounts(before))
  )

  const inbox = await rpc('inbox.list', { limit: 5 })
  report('inbox.list {limit:5}', inbox)
  if (inbox.result)
    console.log(
      '  items:',
      inbox.result.items.length,
      '| unread_count:',
      inbox.result.unread_count,
      '| running items:',
      inbox.result.items.filter(i => i.running).length
    )

  const stored = await rpc('session.list', { scope: 'stored', limit: 5 })
  report("session.list {scope:'stored',limit:5}", stored)
  const rows = stored.result?.sessions ?? []
  console.log(
    '  rows:',
    rows.length,
    '| scope:',
    stored.result?.scope,
    '| next_cursor present:',
    stored.result?.next_cursor != null,
    '| sources:',
    JSON.stringify(tally(rows, r => r.source ?? 'null'))
  )

  const ap = await rpc('approval.pending', { session_id: 'nonexistent_probe' })
  report("approval.pending {session_id:'nonexistent_probe'}", ap)

  // Transcript target: prefer a stored session that is NOT live before the call, so absence after proves no attach.
  const beforeIds = liveIds(before)
  const target = rows.find(r => !beforeIds.has(r.session_id ?? r.id)) ?? rows[0]
  if (target) {
    const sid = target.session_id ?? target.id
    console.log('transcript target: in active_list before =', beforeIds.has(sid), '| row running =', target.running)
    const tr = await rpc('session.transcript', { session_id: sid, order: 'latest', limit: 2 })
    report("session.transcript {order:'latest',limit:2}", tr)
    if (tr.result)
      console.log(
        '  rows:',
        tr.result.rows.length,
        '| reset:',
        tr.result.reset,
        '| next_cursor present:',
        tr.result.next_cursor != null,
        '| row roles:',
        JSON.stringify(tr.result.rows.map(r => r.role)),
        '| row_kinds:',
        JSON.stringify(tr.result.rows.map(r => r.row_kind))
      )
    const after = await rpc('session.active_list', {})
    report('session.active_list (after)', after)
    console.log('  count:', after.result?.sessions?.length, '| by status:', JSON.stringify(statusCounts(after)))
    console.log('  transcript target in active_list after =', liveIds(after).has(sid))
  } else {
    console.log('no stored session to read; transcript skipped')
    const after = await rpc('session.active_list', {})
    console.log('session.active_list (after) count:', after.result?.sessions?.length)
  }
} finally {
  console.log('unsolicited frames received:', JSON.stringify(events))
  ws.close(1000, 'probe done')
  await new Promise(r => {
    ws.addEventListener(
      'close',
      e => {
        console.log('closed cleanly: code', e.code, 'wasClean', e.wasClean)
        r()
      },
      { once: true }
    )
    setTimeout(r, 3000)
  })
}
