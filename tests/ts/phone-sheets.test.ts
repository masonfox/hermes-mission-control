// Phone sheets (mission-control-page "Phone sheets"), the age tint (needs-you-queue "Needs-you age") and the In flight
// clarity pass (in-flight-rollup): sheet open / close / step / advance logic, the 24 h tint, urgency order, the quiet
// idle line, running elapsed time and relative next runs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { botUrgency, byUrgency, isQuietIdle } from '../../src/core/bot-order.ts'
import { AGE_TINT_AFTER_SECONDS, isAged, isStale } from '../../src/core/failure.ts'
import { guardStateResponse, guardSummary } from '../../src/core/guards.ts'
import { buildPage } from '../../src/core/page-model.ts'
import { advanceAfterSend, resolveSheet, stepSheet } from '../../src/core/sheet.ts'
import { formatRelativeNext, formatSpan } from '../../src/core/time.ts'
import type { Summary } from '../../src/core/types.ts'
import { KEYS } from '../../src/data/keys.ts'
import type { HostNode } from './fakes/react.ts'
import { readJson } from './helpers.ts'
import { click, mountPage } from './page-harness.ts'

type Page = Awaited<ReturnType<typeof mountPage>>

// ── Sheet logic (pure) ──

test('sheet: resolveSheet keeps a listed row, hands a vanished row to its neighbour, closes on an empty list', () => {
  const keys = ['a', 'b', 'c']
  assert.deepEqual(resolveSheet(keys, { kind: 'needs-you', key: 'b', index: 0 }), { key: 'b', index: 1 })
  // 'b' acted on and gone: the item now at its position (c) is shown.
  assert.deepEqual(resolveSheet(['a', 'c'], { kind: 'needs-you', key: 'b', index: 1 }), { key: 'c', index: 1 })
  // The last row vanished: the new last row.
  assert.deepEqual(resolveSheet(['a', 'b'], { kind: 'needs-you', key: 'c', index: 2 }), { key: 'b', index: 1 })
  assert.equal(resolveSheet([], { kind: 'needs-you', key: 'a', index: 0 }), null)
  assert.equal(resolveSheet(keys, null), null)
})

test('sheet: Previous / Next wrap around the list; a single row stays put', () => {
  const keys = ['a', 'b', 'c']
  assert.equal(stepSheet(keys, 0, 1), 'b')
  assert.equal(stepSheet(keys, 2, 1), 'a')
  assert.equal(stepSheet(keys, 0, -1), 'c')
  assert.equal(stepSheet(['a'], 0, 1), 'a')
  assert.equal(stepSheet([], 0, 1), null)
})

test('sheet: after an action the next row not itself sending is shown; none left closes it', () => {
  const keys = ['a', 'b', 'c']
  assert.equal(
    advanceAfterSend(keys, 'a', () => false),
    'b'
  )
  assert.equal(
    advanceAfterSend(keys, 'c', () => false),
    'a'
  )
  // b is still sending: skip it.
  assert.equal(
    advanceAfterSend(keys, 'a', k => k === 'b'),
    'c'
  )
  // Everything else is sending (or there is nothing else): close.
  assert.equal(
    advanceAfterSend(keys, 'a', k => k !== 'a'),
    null
  )
  assert.equal(
    advanceAfterSend(['a'], 'a', () => false),
    null
  )
})

// ── Needs-you sheet on the real page ──

const tapped = async (id: string) => {
  const p = await mountPage({ narrow: true })
  p.expand(id)
  return p
}
const sheetText = (p: Page) => p.text(p.sheet() as HostNode)
const position = (p: Page) => {
  const live = p.within(p.sheet()).find(n => n.props['aria-live'] === 'polite')
  return live === undefined ? undefined : /^(\d+) of (\d+)$/.exec(p.text(live))?.slice(1).map(Number)
}

test('phone: tapping a Needs-you row opens the sheet with the existing panel (question, reply box, actions, Snooze)', async () => {
  const p = await tapped('t_3b3fb006')
  const sheet = p.sheet()
  assert.ok(sheet, 'no sheet')
  assert.equal(sheet.props.role, undefined)
  const dialog = p.within(sheet).find(n => n.props.role === 'dialog')
  assert.ok(dialog)
  assert.equal(dialog.props['aria-modal'], 'true')
  const inSheet = p.within(sheet)
  assert.ok(
    inSheet.some(n => n.type === 'Textarea'),
    'the reply box is reused'
  )
  assert.ok(
    inSheet.some(n => n.type === 'Button' && p.text(n).startsWith('Snooze')),
    'Snooze is reused'
  )
  assert.ok(sheetText(p).includes('t_3b3fb006'))
  // The close target and the stepper footer exist; the page behind is inert.
  assert.ok(inSheet.some(n => n.type === 'button' && n.props['aria-label'] === 'Close'))
  assert.equal(p.nodes().find(n => n.type === 'main')?.props.inert, true)
  assert.equal(p.head('t_3b3fb006')?.props['aria-expanded'], undefined, 'the row must not expand in place')
})

test('desktop: a Needs-you row still expands in place and opens no sheet', async () => {
  const p = await mountPage()
  p.expand('t_3b3fb006')
  assert.equal(p.sheet(), undefined)
  assert.equal(p.head('t_3b3fb006')?.props['aria-expanded'], true)
  assert.equal(p.nodes().find(n => n.type === 'main')?.props.inert, false)
})

test('phone: Previous / Next step through the queue without closing, and wrap', async () => {
  const p = await tapped('t_3b3fb006')
  const total = position(p)?.[1] as number
  assert.ok(total > 1)
  const first = sheetText(p)
  assert.equal(position(p)?.[0] !== undefined, true)
  const startAt = position(p)?.[0] as number
  click(p.button('Next'))
  assert.equal(position(p)?.[0], (startAt % total) + 1)
  assert.notEqual(sheetText(p), first)
  click(p.button('Previous'))
  assert.equal(position(p)?.[0], startAt)
  assert.equal(sheetText(p), first)
  // Wrap: Previous from the first item lands on the last.
  while (position(p)?.[0] !== 1) click(p.button('Previous'))
  click(p.button('Previous'))
  assert.equal(position(p)?.[0], total)
})

test('phone: Esc and the close button close the sheet', async () => {
  const p = await tapped('t_3b3fb006')
  const dialog = p.within(p.sheet()).find(n => n.props.role === 'dialog') as HostNode
  const esc = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' })
  dialog.dom.dispatchEvent(esc)
  await p.run.flush()
  assert.equal(p.sheet(), undefined, 'Esc closes')
  assert.equal(p.nodes().find(n => n.type === 'main')?.props.inert, false)
  p.expand('t_3b3fb006')
  assert.ok(p.sheet())
  const close = p.within(p.sheet()).find(n => n.props['aria-label'] === 'Close') as HostNode
  click(close)
  await p.run.flush()
  assert.equal(p.sheet(), undefined, 'the close button closes')
})

test('phone: an action sent from the sheet is written once, then the sheet advances to the next item', async () => {
  const p = await tapped('t_3b3fb006')
  const before = position(p)
  const titleBefore = sheetText(p)
  // An option button of the open item sends through the shared panel logic (the one the desktop panel uses).
  const send = p.within(p.sheet()).find(n => n.type === 'Button' && p.text(n) === 'Merge editions')
  assert.ok(send, 'no option button')
  click(send)
  assert.equal(p.cardWrites().length, 1, 'one write')
  assert.ok(p.sheet(), 'the sheet stays open on the next item')
  assert.notEqual(sheetText(p), titleBefore, 'advanced')
  // The acted-on item left the list at once (optimistic removal): one fewer, and its neighbour took its place.
  assert.deepEqual(position(p), [before?.[0], (before?.[1] ?? 0) - 1])
  await p.run.flush()
})

test('phone: acting on the only item closes the sheet', async () => {
  const p = await mountPage({
    narrow: true,
    summary: s => {
      const k = s.kanban as unknown as { cards: { id: string }[] }
      k.cards = k.cards.filter(c => c.id === 't_3b3fb006')
      ;(s as unknown as { cron: unknown[] }).cron = []
    }
  })
  p.expand('t_3b3fb006')
  assert.deepEqual(position(p), [1, 1])
  const send = p.within(p.sheet()).find(n => n.type === 'Button' && p.text(n) === 'Merge editions')
  assert.ok(send)
  click(send)
  assert.equal(p.sheet(), undefined, 'closed: nothing else is waiting')
})

test('phone: once a refresh drops the row the sheet opened on, acting on the row it shows still advances (wraps)', async () => {
  let gone = false
  const p = await mountPage({
    narrow: true,
    summary: s => {
      const k = s.kanban as unknown as { cards: { id: string }[] }
      const keep = ['t_3b3fb006', 't_7a9e0b11', 't_5c1d2e30'].filter(id => !(gone && id === 't_5c1d2e30'))
      k.cards = k.cards.filter(c => keep.includes(c.id))
      ;(s as unknown as { cron: unknown[] }).cron = []
    }
  })
  p.expand('t_5c1d2e30')
  assert.deepEqual(position(p), [3, 3])
  // The last row is resolved elsewhere: the sheet hands over to the new last row, t_7a9e0b11.
  gone = true
  void p.run.queryClient.invalidateQueries({ queryKey: KEYS.summary })
  await p.run.flush()
  assert.ok(sheetText(p).includes('t_7a9e0b11'), sheetText(p))
  assert.deepEqual(position(p), [2, 2])
  // A note leaves it listed (sending): the sheet wraps to the first row rather than staying on it.
  p.type('just a note')
  click(p.within(p.sheet()).find(n => n.type === 'Button' && p.text(n) === 'Send note'))
  assert.ok(p.sheet(), 'the sheet closed with another item waiting')
  assert.ok(sheetText(p).includes('t_3b3fb006'), sheetText(p))
  await p.run.flush()
})

// ── Age tint ──

test('age tint: amber only past 24 h; "stale" and its order still use 48 h; never red', () => {
  const now = 1_000_000
  assert.equal(AGE_TINT_AFTER_SECONDS, 86400)
  assert.equal(isAged(now - 86400, now), false)
  assert.equal(isAged(now - 86401, now), true)
  assert.equal(isStale(now - 86401, now), false)
  assert.equal(isStale(now - 172801, now), true)
})

const fixtureModel = (edit?: (s: Summary) => void, narrow = false) => {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value as Summary
  edit?.(summary)
  const state = guardStateResponse(readJson('tests/fixtures/state.sample.json')).value
  const now = summary.generated_at
  return buildPage({
    now,
    summary: { ok: true, summary, at: now },
    state: { ok: true, response: state },
    gateway: { at: now, profiles: [] },
    lastVisitAt: null,
    filter: { bot: null, query: '' },
    narrow
  })
}

test('age tint: the page model flags rows past 24 h and the section header names the oldest wait', () => {
  const m = fixtureModel()
  const flags = Object.fromEntries(m.needsYou.map(i => [i.key, i.aged]))
  assert.equal(flags['card:t_7a9e0b11'], true) // 2d
  assert.equal(flags['job:default:d4e5f6a1b2c3'], false) // 4h
  assert.equal(m.oldestWait, '2d')
  assert.equal(m.oldestAged, true)
})

test('age tint: with nothing waiting there is no "oldest" figure', () => {
  const m = fixtureModel(s => {
    s.kanban.cards = []
    s.cron = []
  })
  assert.equal(m.oldestWait, null)
  assert.equal(m.oldestAged, false)
})

test('age tint on the page: row waits past 24 h use the amber stale color, a 4 h wait does not; header shows "oldest 2d"', async () => {
  const p = await mountPage()
  const all = p.nodes()
  const amber = all.filter(n => (n.props.style as { color?: string } | undefined)?.color === 'var(--ui-yellow)')
  assert.ok(
    amber.some(n => /^waiting \d+d/.test(p.text(n))),
    'a multi-day wait is amber'
  )
  assert.equal(
    amber.some(n => p.text(n) === 'waiting 4h'),
    false
  )
  const oldest = amber.find(n => /^oldest \d+d$/.test(p.text(n)))
  assert.ok(oldest, 'no amber "oldest 2d" in the Needs-you header')
  // Never red: no wait or oldest text carries the failure color.
  const red = all.filter(n => (n.props.style as { color?: string } | undefined)?.color === 'var(--ui-red)')
  assert.equal(
    red.some(n => /^(waiting|oldest)/.test(p.text(n))),
    false
  )
})

// ── In flight: urgency order, quiet idle line ──

test('in flight: rows order waiting on you, running, ready/scheduled, idle; ties keep the bot order', () => {
  const board = (over: Record<string, number>) =>
    ({
      running: 0,
      ready: 0,
      todo: 0,
      triage: 0,
      scheduled: 0,
      review: 0,
      blocked_person: 0,
      waiting_cards_time: 0,
      done: 0,
      active: [],
      ...over
    }) as never
  const none = { waitingOnYou: 0, notes: 0, unavailable: false }
  assert.equal(botUrgency({ ...none, board: board({}), waitingOnYou: 2 }), 0)
  assert.equal(botUrgency({ ...none, board: board({ running: 1, scheduled: 3 }) }), 1)
  assert.equal(botUrgency({ ...none, board: board({ ready: 1 }) }), 2)
  assert.equal(botUrgency({ ...none, board: board({ scheduled: 1 }) }), 2)
  assert.equal(botUrgency({ ...none, board: board({}), notes: 1 }), 2)
  assert.equal(botUrgency({ ...none, board: board({}) }), 3)
  const rows = [
    { bot: 'default', urgency: 3 as const },
    { bot: 'ops', urgency: 1 as const },
    { bot: 'dev', urgency: 0 as const },
    { bot: 'librarian', urgency: 1 as const }
  ]
  assert.deepEqual(
    byUrgency(rows).map(r => r.bot),
    ['dev', 'ops', 'librarian', 'default']
  )
})

test('in flight: the page model puts the bot waiting on you ahead of an idle one, regardless of the fixed bot order', () => {
  const m = fixtureModel(s => {
    s.kanban.cards = s.kanban.cards.filter(c => c.assignee === 'dev')
    s.cron = s.cron.map(c => ({ ...c, jobs: [] }))
    s.kanban.bots.ops = { ...s.kanban.bots.ops, running: 1 } as never
  })
  const order = m.bots.map(b => [b.bot, b.urgency])
  assert.deepEqual(
    order.map(o => o[1]),
    [...order.map(o => o[1] as number)].sort((a, b) => a - b)
  )
  assert.equal(m.bots[0]?.bot, 'dev', 'waiting on you leads')
  assert.equal(m.bots[1]?.bot, 'ops', 'then running')
})

test('in flight: a healthy idle bot with no jobs collapses; anything else keeps its row', () => {
  const idle = { board: undefined, waitingOnYou: 0, notes: 0, unavailable: false, jobs: 0 }
  assert.equal(isQuietIdle(idle), true)
  assert.equal(isQuietIdle({ ...idle, jobs: 1 }), false, 'has a job to show')
  assert.equal(isQuietIdle({ ...idle, notes: 1 }), false, 'has a failure note')
  assert.equal(isQuietIdle({ ...idle, unavailable: true }), false, 'gateway unreadable')
  assert.equal(isQuietIdle({ ...idle, waitingOnYou: 1 }), false)
})

test('in flight on the page: an idle bot with no jobs is one quiet line (not a row) and is not a sheet target', async () => {
  const edit = (s: { kanban: { cards: unknown[] }; cron: { profile: string; jobs: unknown[] }[] }) => {
    s.kanban.cards = []
    for (const c of s.cron) if (c.profile === 'dev') c.jobs = []
  }
  const p = await mountPage({ narrow: true, summary: edit as never })
  const quiet = p.nodes().filter(n => n.props['data-mc-quiet'] !== undefined)
  assert.deepEqual(
    quiet.map(n => n.props['data-mc-quiet']),
    ['dev']
  )
  assert.match(p.text(quiet[0] as HostNode), /dev · idle, nothing scheduled/)
  assert.equal(
    p.nodes().some(n => n.props.role === 'button' && p.text(n).startsWith('dev')),
    false,
    'no full row for the idle bot'
  )
})

// ── In flight: running elapsed time, relative next runs ──

test('in flight: a running card shows elapsed time (from the board "since") and its latest line', () => {
  const m = fixtureModel(s => {
    const ops = s.kanban.bots.ops as { active: { since: number }[] }
    ops.active[0]!.since = s.generated_at - 18 * 60
  })
  const ops = m.bots.find(b => b.bot === 'ops')
  const run = ops?.active.find(a => a.status === 'running')
  assert.equal(run?.elapsed, '18m')
  assert.equal(run?.latest, 'Copied 3 of 5 snapshots')
  // A ready card has no elapsed time.
  assert.equal(ops?.active.find(a => a.status === 'ready')?.elapsed, null)
})

test('in flight: with no start time on the card (since 0) the elapsed line is omitted', () => {
  const m = fixtureModel(s => {
    ;(s.kanban.bots.ops as { active: { since: number }[] }).active[0]!.since = 0
  })
  assert.equal(m.bots.find(b => b.bot === 'ops')?.active[0]?.elapsed, null)
})

test('in flight on the page: the running bot row carries "running <elapsed> · last activity: <latest>"', async () => {
  const p = await mountPage({ narrow: true })
  const line = p
    .nodes()
    .find(n => n.type === 'div' && /^running .+ · last activity: Copied 3 of 5 snapshots$/.test(p.text(n)))
  assert.ok(line, 'no running line')
})

test('next runs read relative with the absolute time as the tooltip', () => {
  const now = 1_000_000
  assert.equal(formatSpan(6 * 60), '6m')
  assert.equal(formatSpan(3600 + 6 * 60), '1h 6m')
  assert.equal(formatSpan(3 * 3600), '3h')
  assert.equal(formatSpan(2 * 86400 + 4 * 3600), '2d 4h')
  assert.equal(formatRelativeNext(now + 3960, now), 'in 1h 6m')
  assert.equal(formatRelativeNext(now - 5, now), null, 'overdue falls back to the clock')
  const m = fixtureModel()
  const j = m.bots.flatMap(b => b.jobs).find(x => x.nextAbs !== null)
  assert.ok(j)
  assert.match(j.next, /^in |^[A-Z][a-z]{2} \d|^[A-Z][a-z]{2} /)
})

// ── In-flight sheet ──

test('phone: tapping a bot row opens its sheet (active cards, jobs as job cards) and steps bot to bot', async () => {
  const p = await mountPage({ narrow: true })
  const opsHead = p.nodes().find(n => n.props.role === 'button' && p.text(n).startsWith('ops')) as HostNode
  assert.equal(opsHead.props['aria-haspopup'], 'dialog')
  click(opsHead)
  const sheet = p.sheet()
  assert.ok(sheet)
  const texts = p.within(sheet).map(n => p.text(n))
  assert.ok(texts.some(t => t.startsWith('Active cards · ')))
  assert.ok(texts.includes('Scheduled jobs · 2'))
  assert.equal(p.within(sheet).filter(n => n.props['data-mc-job'] !== undefined).length, 2)
  assert.ok(
    texts.some(t => t.includes('t_8e41c2a0')),
    'the running card is listed with its id'
  )
  const total = position(p)?.[1] as number
  assert.ok(total >= 2)
  const at = position(p)?.[0] as number
  click(p.button('Next'))
  assert.equal(position(p)?.[0], (at % total) + 1)
  assert.ok(p.sheet(), 'stepping keeps the sheet open')
})

test('desktop: a bot row still expands in place and opens no sheet', async () => {
  const p = await mountPage()
  const head = p.nodes().find(n => n.props.role === 'button' && p.text(n).startsWith('ops')) as HostNode
  click(head)
  assert.equal(p.sheet(), undefined)
  assert.equal(
    p.nodes().find(n => n.props.role === 'button' && p.text(n).startsWith('ops'))?.props['aria-expanded'],
    true
  )
})
