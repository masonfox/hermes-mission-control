import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cardItemCount, classify } from '../../src/core/classify.ts'
import { guardStateResponse, guardSummary } from '../../src/core/guards.ts'
import {
  botStatusLine,
  botStatusParts,
  cardName,
  cardNameText,
  cronLine,
  lineText,
  orderBots,
  quietNoteLine,
  totalsLine,
  totalsParts,
  unavailableLine,
  waitingByBot
} from '../../src/core/totals.ts'
import type { BoardCounts, BotBoard } from '../../src/core/types.ts'
import { ZERO_COUNTS } from '../../src/core/types.ts'
import { card, cronProfile, job, NOW, readJson, TZ } from './helpers.ts'

const utc = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) / 1000
const counts = (over: Partial<BoardCounts>): BoardCounts => ({ ...ZERO_COUNTS, ...over })
const board = (over: Partial<BotBoard>): BotBoard => ({ ...ZERO_COUNTS, active: [], ...over })
const classifyCards = (cards: ReturnType<typeof card>[]) =>
  classify({ now: NOW, cards, cron: [], waiting: [], reports: [], state: { snoozes: [], archived: [] } })

test('spec example: "0 waiting on you · 6 waiting on cards/time · 4 todo · 2 scheduled · 101 done"', () => {
  assert.equal(
    totalsLine({
      totals: counts({ waiting_cards_time: 6, todo: 4, scheduled: 2, done: 101 }),
      needsYou: [],
      snoozed: []
    }),
    '0 waiting on you · 6 waiting on cards/time · 4 todo · 2 scheduled · 101 done'
  )
})

test('spec: nothing needs Mason, six dependency/transient, two scheduled', () => {
  assert.equal(
    totalsLine({ totals: counts({ waiting_cards_time: 6, scheduled: 2 }), needsYou: [], snoozed: [] }),
    '0 waiting on you · 6 waiting on cards/time · 2 scheduled'
  )
})

test('consistency: waiting on you equals the card items in Needs you (fixture, snoozes applied)', () => {
  const s = guardSummary(readJson('tests/ts/fixtures/summary.sample.json')).value
  assert.ok(s)
  const state = guardStateResponse(readJson('tests/ts/fixtures/state.sample.json')).value.state
  const out = classify({ now: NOW, cards: s.kanban.cards, cron: s.cron, waiting: [], reports: [], state })
  const line = totalsLine({ totals: s.kanban.totals, needsYou: out.needsYou, snoozed: out.snoozed })
  assert.equal(line, '4 waiting on you · 6 waiting on cards/time · 4 todo · 2 scheduled · 101 done · 1 snoozed')
  assert.equal(Number(/^(\d+) waiting on you/.exec(line)?.[1]), cardItemCount(out.needsYou))
})

test('totalsParts: the texts joined with " · " are exactly totalsLine, and only "waiting on you" is accent', () => {
  const s = guardSummary(readJson('tests/ts/fixtures/summary.sample.json')).value
  assert.ok(s)
  const state = guardStateResponse(readJson('tests/ts/fixtures/state.sample.json')).value.state
  const out = classify({ now: NOW, cards: s.kanban.cards, cron: s.cron, waiting: [], reports: [], state })
  const inputs = [
    { totals: counts({ waiting_cards_time: 6, todo: 4, scheduled: 2, done: 101 }), needsYou: [], snoozed: [] },
    { totals: counts({ waiting_cards_time: 6, scheduled: 2 }), needsYou: [], snoozed: [] },
    { totals: counts({}), needsYou: [], snoozed: [] },
    { totals: s.kanban.totals, needsYou: out.needsYou, snoozed: out.snoozed }
  ]
  for (const input of inputs) {
    const parts = totalsParts(input)
    assert.equal(parts.map(p => p.text).join(' · '), totalsLine(input))
    assert.deepEqual(
      parts.filter(p => p.accent).map(p => p.key),
      ['waitingOnYou']
    )
    assert.match(parts[0]?.text ?? '', /^\d+ waiting on you$/)
  }
  assert.deepEqual(
    totalsParts(inputs[3] as (typeof inputs)[number]).map(p => [p.key, p.text]),
    [
      ['waitingOnYou', '4 waiting on you'],
      ['waitingCardsTime', '6 waiting on cards/time'],
      ['todo', '4 todo'],
      ['scheduled', '2 scheduled'],
      ['done', '101 done'],
      ['snoozed', '1 snoozed']
    ]
  )
})

test('approvals, clarify and failed items are not counted as waiting on you in the totals', () => {
  const out = classify({
    now: NOW,
    cards: [card({ id: 't_1' })],
    cron: [cronProfile('ops', [job({ last_status: 'error', failure_streak: 2 })])],
    waiting: [
      {
        profile: 'ops',
        session: { id: 's', title: null, source: 'desktop', status: 'waiting', last_active: NOW, started_at: NOW },
        approvals: [],
        clarify: null
      }
    ],
    reports: [],
    state: { snoozes: [], archived: [] }
  })
  assert.equal(out.needsYou.length, 3)
  assert.match(totalsLine({ totals: counts({}), needsYou: out.needsYou, snoozed: [] }), /^1 waiting on you/)
})

test('untyped blocks are waiting on you; no "unclassified" figure, no bare "blocked"', () => {
  const cards = [
    ...[1, 2, 3, 4].map(i => card({ id: `t_u${i}`, block_kind: null })),
    ...[1, 2].map(i => card({ id: `t_n${i}`, block_kind: 'needs_input' }))
  ]
  const out = classifyCards(cards)
  const line = totalsLine({ totals: counts({ blocked_person: 6 }), needsYou: out.needsYou, snoozed: out.snoozed })
  assert.equal(line, '6 waiting on you · 0 waiting on cards/time')
  assert.doesNotMatch(line, /unclassified/i)
  assert.doesNotMatch(line, /\bblocked\b/i)
})

test('card naming: "Card title (t_id)" with the id as its own part', () => {
  assert.deepEqual(cardName('  Merge editions ', 't_3b3fb006'), { title: 'Merge editions', id: 't_3b3fb006' })
  assert.equal(cardNameText(cardName('Merge editions', 't_3b3fb006')), 'Merge editions (t_3b3fb006)')
  assert.equal(cardNameText(cardName('', 't_1')), '(t_1)')
})

test('bot line: working bot', () => {
  const ops = board({
    running: 1,
    active: [
      {
        id: 't_8e41c2a0',
        title: 'Migrate Honcho DB backup to NAS snapshot',
        status: 'running',
        latest: null,
        since: NOW
      }
    ]
  })
  assert.equal(
    botStatusLine({ board: ops, waitingOnYou: 0 }),
    '1 running · Migrate Honcho DB backup to NAS snapshot (t_8e41c2a0)'
  )
  const parts = botStatusParts({ board: ops, waitingOnYou: 0 })
  assert.deepEqual(parts[1], {
    kind: 'card',
    card: { title: 'Migrate Honcho DB backup to NAS snapshot', id: 't_8e41c2a0' }
  })
})

test('bot line: idle, idle with waiting on you, ready, scheduled, unknown bot', () => {
  assert.equal(botStatusLine({ board: board({ todo: 3, done: 9 }), waitingOnYou: 0 }), 'Idle')
  assert.equal(botStatusLine({ board: board({}), waitingOnYou: 3 }), 'Idle · 3 waiting on you')
  const waitingPart = botStatusParts({ board: board({}), waitingOnYou: 3 })[1]
  assert.deepEqual(waitingPart, { kind: 'waiting', text: '3 waiting on you', count: 3 })
  assert.equal(
    botStatusLine({
      board: board({ ready: 2, active: [{ id: 't_r', title: 'Next up', status: 'ready', latest: null, since: NOW }] }),
      waitingOnYou: 0
    }),
    '2 ready · Next up (t_r)'
  )
  assert.equal(botStatusLine({ board: board({ scheduled: 2 }), waitingOnYou: 1 }), '2 scheduled · 1 waiting on you')
  assert.equal(botStatusLine({ board: undefined, waitingOnYou: 0 }), 'Idle')
})

test('bot line, phone: the scheduled figure is labeled "scheduled cards"; desktop parts are unchanged', () => {
  const b = board({ scheduled: 2 })
  assert.equal(lineText(botStatusParts({ board: b, waitingOnYou: 1 })), '2 scheduled · 1 waiting on you')
  assert.equal(
    lineText(botStatusParts({ board: b, waitingOnYou: 1, labeled: true })),
    '2 scheduled cards · 1 waiting on you'
  )
  assert.equal(
    lineText(botStatusParts({ board: board({ scheduled: 1 }), waitingOnYou: 0, labeled: true })),
    '1 scheduled card'
  )
  // Only the scheduled figure changes: running, ready and idle lines are the same with the flag.
  for (const other of [board({ running: 1, scheduled: 2 }), board({ ready: 1 }), board({ todo: 3 })]) {
    assert.deepEqual(
      botStatusParts({ board: other, waitingOnYou: 2, labeled: true }),
      botStatusParts({ board: other, waitingOnYou: 2 })
    )
  }
})

test('bot line: a card shown in Needs you is excluded from active lines', () => {
  const b = board({
    running: 1,
    active: [{ id: 't_x', title: 'Shown above', status: 'running', latest: null, since: NOW }]
  })
  assert.equal(
    botStatusLine({ board: b, waitingOnYou: 1, needsYouCardIds: new Set(['t_x']) }),
    '1 running · 1 waiting on you'
  )
})

test('waiting-by-bot counts every visible item of the bot', () => {
  assert.deepEqual(
    [...waitingByBot([{ bot: 'librarian' }, { bot: 'librarian' }, { bot: null }, { bot: 'ops' }])],
    [
      ['librarian', 2],
      ['ops', 1]
    ]
  )
})

test('cron line: "3 jobs · last checked 11:55 AM · next in 3h 55m" (relative; the clock is the tooltip)', () => {
  const jobs = [
    job({ id: 'a', last_run_at: utc(2026, 12, 3, 17, 55), next_run_at: utc(2026, 12, 3, 21, 55) }),
    job({ id: 'b', last_run_at: utc(2026, 12, 3, 13), next_run_at: utc(2026, 12, 4, 13) }),
    job({ id: 'c', last_run_at: null, next_run_at: utc(2026, 12, 3, 19), paused: true })
  ]
  assert.equal(cronLine(cronProfile('ops', jobs), NOW, TZ), '3 jobs · last checked 11:55 AM · next in 3h 55m')
  assert.equal(cronLine(cronProfile('ops', [job({ last_run_at: null, next_run_at: null })]), NOW, TZ), '1 job')
})

test('cron line gaps: job state unavailable vs no scheduled jobs', () => {
  assert.equal(cronLine(undefined, NOW, TZ), 'job state unavailable')
  assert.equal(
    cronLine({ profile: 'ops', state: 'unreadable', error: 'bad json', jobs: [] }, NOW, TZ),
    'job state unavailable'
  )
  assert.equal(cronLine({ profile: 'dev', state: 'no_jobs', error: null, jobs: [] }, NOW, TZ), 'no scheduled jobs')
})

test('quiet failure note: "infra scout failed 11:00 AM · next run 3:00 PM"', () => {
  const note = {
    job: job({ name: 'infra scout' }),
    failedAt: utc(2026, 12, 3, 17),
    nextRunAt: utc(2026, 12, 3, 21)
  }
  assert.equal(quietNoteLine(note, NOW, TZ), 'infra scout failed 11:00 AM · next run 3:00 PM')
  assert.equal(quietNoteLine({ ...note, nextRunAt: null }, NOW, TZ), 'infra scout failed 11:00 AM')
  assert.doesNotMatch(quietNoteLine(note, NOW, TZ), /retr/i)
})

test('unavailable row: "unavailable · last good data 11:55 AM"', () => {
  assert.equal(unavailableLine(utc(2026, 12, 3, 17, 55), NOW, TZ), 'unavailable · last good data 11:55 AM')
  assert.equal(unavailableLine(null, NOW, TZ), 'unavailable')
})

test('bot order: default, ops, dev, librarian, then others', () => {
  assert.deepEqual(orderBots(['librarian', 'zeta', 'default', 'alpha', 'ops', 'dev']), [
    'default',
    'ops',
    'dev',
    'librarian',
    'alpha',
    'zeta'
  ])
})

test('lineText joins with middots', () => {
  assert.equal(
    lineText([
      { kind: 'text', text: 'a' },
      { kind: 'card', card: { title: 'T', id: 't_1' } }
    ]),
    'a · T (t_1)'
  )
})
