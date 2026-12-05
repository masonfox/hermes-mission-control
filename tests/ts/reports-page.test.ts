// The real page (src/ui/page.tsx) mounted with the fake runtime: the grouped Reports list and the viewer (reports-modal).
// Acceptance criteria: AC1, AC8, AC9, AC13-AC15, AC17, AC23, AC24 (reply), AC25, AC26, plus read semantics (Q8) and the
// no-HTML-injection rule (AC19). DOM-level criteria (focus, Tab trap, overflow, tap targets) are measured in Chromium by
// scripts/visual/reports.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { InboxItem } from '../../src/core/gateway-types.ts'
import type { HostNode } from './fakes/react.ts'
import { readJson, report } from './helpers.ts'
import { runPlugin } from './plugin-run.ts'

const NOW_S = Math.floor(Date.now() / 1000)
const item = (id: string, job: string, name: string, agoH: number, over: Partial<InboxItem> = {}) =>
  report({
    profile: 'default',
    session_id: id,
    job_id: job,
    job_name: name,
    delivered_at: NOW_S - agoH * 3600,
    unread: false,
    preview: `${name}: a summary line that is long enough to be picked up`,
    ...over
  })

interface Setup {
  items?: InboxItem[]
  hash?: string
}

async function mountReports(setup: Setup = {}) {
  const items = setup.items ?? [
    item('a1', 'jobA', 'Briefing', 2, { unread: true }),
    item('a2', 'jobA', 'Briefing', 26, { unread: true }),
    item('a3', 'jobA', 'Briefing', 50),
    item('b1', 'jobB', 'Weekly review', 5)
  ]
  const archived: string[] = []
  const g = globalThis as unknown as Record<string, unknown>
  const replaced: string[] = []
  g.location = { hash: setup.hash ?? '' }
  g.history = {
    state: null,
    replaceState: (_s: unknown, _t: string, url: string) => void replaced.push(url),
    back: () => undefined
  }
  const run = await runPlugin({
    requestProfile: async (route, method, params) => {
      const profile = typeof route === 'string' ? route : (route as { profile: string }).profile
      if (method === 'inbox.list') return { items: profile === 'default' ? items : [], unread_count: 0 }
      if (method === 'session.active_list') return { sessions: [] }
      if (method === 'inbox.read') {
        const it = items.find(i => i.session_id === params?.session_id)
        if (it !== undefined) it.unread = params?.read !== true
        return {}
      }
      return {}
    },
    rest: async (path, o) => {
      if (path === '/summary') return readJson('tests/fixtures/summary.sample.json')
      if (o?.method === 'PUT' && path === '/state') {
        const body = o.body as { op: string; key: string }
        if (body.op === 'archive') archived.push(body.key)
        if (body.op === 'unarchive') archived.splice(archived.indexOf(body.key), 1)
      }
      return { ok: true, label: null, state: { version: 1, snoozes: [], archived: [...archived], last_visit_at: null } }
    }
  })
  const root = run.mountPage()
  await run.flush()
  const nodes = () => run.R.allNodes(root.tree())
  const text = (n: HostNode) => run.R.textOf(n)
  const groupRows = () => nodes().filter(n => n.props['data-mc-popup'] !== undefined)
  const dialog = () => nodes().find(n => n.props.role === 'dialog')
  const within = (n: HostNode | undefined) => (n === undefined ? [] : run.R.allNodes([n]))
  const click = (n: HostNode | undefined) => {
    assert.ok(n !== undefined, 'no such element')
    ;(n.props.onClick as (e?: unknown) => void)({
      stopPropagation: () => undefined,
      currentTarget: n.dom,
      target: n.dom
    })
  }
  const button = (label: string) =>
    within(dialog()).find(n => (n.type === 'Button' || n.type === 'button') && text(n) === label)
  const railRows = () => within(dialog()).filter(n => n.props['data-mc-run'] !== undefined)
  const current = () => railRows().findIndex(n => n.props['aria-current'] === 'true')
  const meta = () => text(within(dialog()).find(n => n.props.id === 'mc-viewer-meta') as HostNode)
  const key = async (k: string) => {
    const d = dialog()
    assert.ok(d !== undefined, 'no dialog')
    const e = Object.assign(new Event('keydown'), {
      key: k,
      preventDefault: () => undefined,
      stopPropagation: () => undefined
    })
    Object.defineProperty(e, 'target', { value: d.dom })
    d.dom.dispatchEvent(e)
    await run.flush()
  }
  const reads = () =>
    run.calls.filter(c => c.name === 'inbox.read').map(c => c.params as { session_id: string; read: boolean })
  return {
    run,
    root,
    items,
    archived,
    replaced,
    nodes,
    text,
    groupRows,
    dialog,
    within,
    click,
    button,
    railRows,
    current,
    meta,
    key,
    reads
  }
}

test('AC1/AC8: Reports shows one row per report type; a row opens a dialog, it does not expand', async () => {
  const t = await mountReports()
  const rows = t.groupRows()
  assert.equal(rows.length, 2, 'four runs of two jobs make two rows')
  for (const r of rows) {
    assert.equal(r.props['aria-haspopup'], 'dialog')
    assert.equal(r.props['aria-expanded'], undefined)
  }
  assert.match(t.text(rows[0] as HostNode), /3 runs/)
  assert.match(t.text(rows[1] as HostNode), /1 run(?!s)/)
  assert.equal(t.dialog(), undefined)
})

test('AC8/AC26/Q8: opening a type shows its latest run, pushes the deep link, and marks only that run read', async () => {
  const t = await mountReports()
  t.click(t.groupRows()[0])
  await t.run.flush()
  const d = t.dialog()
  assert.ok(d !== undefined)
  assert.equal(d.props['aria-modal'], 'true')
  assert.equal(t.railRows().length, 3)
  assert.equal(t.current(), 0, 'the latest run is current')
  assert.deepEqual(t.reads(), [{ session_id: 'a1', read: true }], 'a2 stays unread: opening marks that run only')
  const nav = t.run.calls.filter(c => c.name === 'navigate')
  assert.deepEqual(
    nav.map(c => c.params),
    ['/mission-control?report=jobA'],
    'one history entry per open, run omitted for the latest'
  )
})

test('AC14/AC15: [ and ] step through the runs; switching marks that run read and replaces the URL', async () => {
  const t = await mountReports()
  t.click(t.groupRows()[0])
  await t.run.flush()
  await t.key(']')
  assert.equal(t.current(), 0, 'no newer run than the latest')
  await t.key('[')
  assert.equal(t.current(), 1)
  await t.run.flush()
  assert.ok(
    t.reads().some(r => r.session_id === 'a2' && r.read),
    'the older unread run is marked read when shown'
  )
  assert.deepEqual(t.replaced.at(-1), '#/mission-control?report=jobA&run=a2')
  await t.key('[')
  assert.equal(t.current(), 2)
  await t.key('[')
  assert.equal(t.current(), 2, 'stops at the oldest run')
  await t.key(']')
  assert.equal(t.current(), 1)
  // The URL never grows history: opening pushed once through the router, stepping only replaced.
  assert.equal(t.run.calls.filter(c => c.name === 'navigate').length, 1)
})

test('AC13/AC14: a rail click switches runs; the current run is aria-current', async () => {
  const t = await mountReports()
  t.click(t.groupRows()[0])
  await t.run.flush()
  t.click(t.railRows()[2])
  await t.run.flush()
  assert.equal(t.current(), 2)
  assert.equal(t.railRows().filter(n => n.props['aria-current'] === 'true').length, 1)
  assert.deepEqual(t.replaced.at(-1), '#/mission-control?report=jobA&run=a3')
  t.click(t.railRows()[0])
  await t.run.flush()
  assert.deepEqual(t.replaced.at(-1), '#/mission-control?report=jobA', 'the latest run is not named in the URL')
})

test('AC9: Esc closes the viewer', async () => {
  const t = await mountReports()
  t.click(t.groupRows()[0])
  await t.run.flush()
  assert.ok(t.dialog() !== undefined)
  await t.key('Escape')
  assert.equal(t.dialog(), undefined)
})

test('AC17: a type with one run has no rail and says "Only run"', async () => {
  const t = await mountReports()
  t.click(t.groupRows()[1])
  await t.run.flush()
  assert.equal(t.railRows().length, 0)
  assert.match(t.meta(), /Only run/)
  const older = t.within(t.dialog()).find(n => n.props.id === 'mc-older')
  const newer = t.within(t.dialog()).find(n => n.props.id === 'mc-newer')
  assert.equal(older?.props.disabled, true)
  assert.equal(newer?.props.disabled, true)
})

test('AC25: Archive archives the viewed run and moves to the next older; the last run closes the viewer', async () => {
  const t = await mountReports()
  t.click(t.groupRows()[0])
  await t.run.flush()
  t.click(t.button('Archive'))
  await t.run.flush()
  assert.deepEqual(t.archived, ['report:default:a1'])
  assert.equal(t.current(), 0)
  assert.equal(t.railRows().length, 2)
  t.click(t.button('Archive'))
  await t.run.flush()
  t.click(t.button('Archive'))
  await t.run.flush()
  assert.deepEqual(t.archived, ['report:default:a1', 'report:default:a2', 'report:default:a3'])
  assert.equal(t.dialog(), undefined, 'the type is gone with its last run')
  assert.equal(t.groupRows().length, 1)
})

test('AC25: Mark unread marks the viewed run unread (and only it)', async () => {
  const t = await mountReports()
  t.click(t.groupRows()[0])
  await t.run.flush()
  t.click(t.button('Mark unread'))
  await t.run.flush()
  assert.deepEqual(t.reads().at(-1), { session_id: 'a1', read: false })
  assert.equal(t.items.find(i => i.session_id === 'a1')?.unread, true)
})

test('Mark all read marks every unread run of the viewed type read (per-run read state), then disables', async () => {
  const t = await mountReports({
    items: [
      item('a1', 'jobA', 'Briefing', 2, { unread: true }),
      item('a2', 'jobA', 'Briefing', 26, { unread: true }),
      item('a3', 'jobA', 'Briefing', 50, { unread: true }),
      item('b1', 'jobB', 'Weekly review', 5, { unread: true })
    ]
  })
  t.click(t.groupRows()[0])
  await t.run.flush()
  // Opening a run marks that run read; two older runs of the type remain unread.
  const btn = () => t.within(t.dialog()).find(n => t.text(n).startsWith('Mark all read'))
  assert.equal(t.text(btn() as HostNode), 'Mark all read (2)')
  assert.notEqual(btn()?.props.disabled, true)
  t.click(btn())
  await t.run.flush()
  const sessions = t
    .reads()
    .filter(r => r.read)
    .map(r => r.session_id)
    .sort()
  assert.deepEqual(sessions, ['a1', 'a2', 'a3'], 'every run of the type, nothing of another type')
  assert.equal(t.items.find(i => i.session_id === 'b1')?.unread, true)
  assert.equal(t.text(btn() as HostNode), 'Mark all read')
  assert.equal(btn()?.props.disabled, true)
})

test('AC24: Continue with <bot> reveals the reply box empty; typing [ ] j k only types', async () => {
  const t = await mountReports()
  t.click(t.groupRows()[0])
  await t.run.flush()
  assert.equal(
    t.within(t.dialog()).some(n => n.type === 'Textarea'),
    false
  )
  t.click(t.button('Continue with default'))
  await t.run.flush()
  const box = t.within(t.dialog()).find(n => n.type === 'Textarea')
  assert.ok(box !== undefined)
  assert.equal(box.props.value, '')
  const before = t.current()
  const e = Object.assign(new Event('keydown'), {
    key: '[',
    preventDefault: () => undefined,
    stopPropagation: () => undefined
  })
  // The key event comes from the reply field (a text target) and bubbles to the dialog's handler.
  class FakeField {
    tagName = 'TEXTAREA'
    isContentEditable = false
  }
  ;(globalThis as unknown as { HTMLElement: unknown }).HTMLElement = FakeField
  Object.defineProperty(e, 'target', { value: new FakeField() })
  t.dialog()?.dom.dispatchEvent(e)
  assert.equal(t.current(), before, '[ typed in the reply field must not step to an older run')
  // Control: the same key from a non-text target steps.
  await t.key('[')
  assert.equal(t.current(), before + 1)
})

test('AC23: a running run disables Continue and says why', async () => {
  const t = await mountReports({
    items: [item('r1', 'jobR', 'Scout', 1, { running: true }), item('r0', 'jobR', 'Scout', 30)]
  })
  assert.match(t.text(t.groupRows()[0] as HostNode), /Run in progress/)
  t.click(t.groupRows()[0])
  await t.run.flush()
  assert.equal(t.button('Continue with default')?.props.disabled, true)
  assert.match(t.text(t.within(t.dialog()).find(n => n.type === 'footer') as HostNode), /This run is still going/)
})

test('AC26: a deep link opens that type and run on load; an unknown run falls back to the latest', async () => {
  const t = await mountReports({ hash: '#/mission-control?report=jobA&run=a2' })
  assert.ok(t.dialog() !== undefined, 'the viewer opens from the URL')
  assert.equal(t.current(), 1)
  const u = await mountReports({ hash: '#/mission-control?report=jobA&run=nope' })
  assert.equal(u.current(), 0)
})

test('AC26 / 5.5: an unknown report falls back to the list and the URL is cleaned', async () => {
  const t = await mountReports({ hash: '#/mission-control?report=nope' })
  assert.equal(t.dialog(), undefined)
  assert.equal(t.groupRows().length, 2)
  assert.equal(t.replaced.at(-1), '#/mission-control')
})

test('AC19: the viewer and list never inject HTML', () => {
  for (const f of ['src/ui/report-viewer.tsx', 'src/ui/reports.tsx', 'src/ui/markdown.tsx']) {
    const src = readFileSync(f, 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '')
    assert.doesNotMatch(src, /dangerouslySetInnerHTML|innerHTML/, f)
  }
})
