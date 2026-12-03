import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classify } from '../../src/core/classify.ts'
import { guardSummary } from '../../src/core/guards.ts'
import type { HeadlineInput, SourceGap } from '../../src/core/headline.ts'
import { botDisplayName, headline, sinceLastVisit, sinceLine, waitingOnClause } from '../../src/core/headline.ts'
import { buildPage } from '../../src/core/page-model.ts'
import { job, NOW, prng, readJson, SEVEN_OH_TWO, TZ } from './helpers.ts'

const bots = (...names: (string | null)[]) => names.map(bot => ({ bot }))
const scout = { profile: 'ops', job: job({ name: 'infra scout' }), streak: 1 }

function h(over: Partial<HeadlineInput>): string {
  return headline({
    items: [],
    quietNotes: [],
    gaps: [],
    lastVisitAt: null,
    cardsDoneSince: null,
    now: NOW,
    tz: TZ,
    ...over
  })
}

test('Busy: "4 things need you. Librarian is waiting on 3. Everything else is moving."', () => {
  assert.equal(
    h({ items: bots('librarian', 'librarian', 'dev', 'librarian') }),
    '4 things need you. Librarian is waiting on 3. Everything else is moving.'
  )
})

test('Busy with no bot owning 2+ items, or a tie: no waiting-on clause', () => {
  assert.equal(h({ items: bots('ops', 'dev', 'librarian') }), '3 things need you. Everything else is moving.')
  assert.equal(h({ items: bots('ops', 'ops', 'dev', 'dev') }), '4 things need you. Everything else is moving.')
})

test('Singular: "1 thing needs you." plus the clause only when a bot owns it', () => {
  assert.equal(h({ items: bots('dev') }), '1 thing needs you. Dev is waiting on it. Everything else is moving.')
  assert.equal(h({ items: bots(null) }), '1 thing needs you. Everything else is moving.')
})

test('Unassigned cards never name a bot', () => {
  assert.equal(waitingOnClause(bots(null, null, 'ops')), null)
})

test('Busy with a quiet failure drops "Everything else is moving."', () => {
  assert.equal(
    h({ items: bots('librarian', 'librarian'), quietNotes: [scout] }),
    '2 things need you. Librarian is waiting on 2.'
  )
})

test('Healthy: "Nothing needs you. N cards finished since 7:02 AM."', () => {
  assert.equal(
    h({ lastVisitAt: SEVEN_OH_TWO, cardsDoneSince: 3 }),
    'Nothing needs you. 3 cards finished since 7:02 AM.'
  )
  assert.equal(h({ lastVisitAt: SEVEN_OH_TWO, cardsDoneSince: 1 }), 'Nothing needs you. 1 card finished since 7:02 AM.')
})

test('Healthy with no last visit or nothing finished: just "Nothing needs you."', () => {
  assert.equal(h({ lastVisitAt: null, cardsDoneSince: 5 }), 'Nothing needs you.')
  assert.equal(h({ lastVisitAt: SEVEN_OH_TWO, cardsDoneSince: 0 }), 'Nothing needs you.')
})

test('Broken but not on Mason: "Nothing needs you, but ops infra scout has failed once."', () => {
  assert.equal(h({ quietNotes: [scout] }), 'Nothing needs you, but ops infra scout has failed once.')
  assert.equal(h({ quietNotes: [{ ...scout, streak: 2 }] }), 'Nothing needs you, but ops infra scout has failed twice.')
  assert.equal(
    h({ quietNotes: [{ ...scout, streak: 5 }] }),
    'Nothing needs you, but ops infra scout has failed 5 times.'
  )
  assert.equal(h({ quietNotes: [scout, scout] }), 'Nothing needs you, but 2 jobs have failed.')
})

test('Offline source: names the source instead of claiming nothing needs you', () => {
  assert.equal(
    h({ items: bots('ops', 'ops'), gaps: [{ kind: 'gateway', profile: 'librarian' }] }),
    "Can't reach librarian; 2 things need you. Ops is waiting on 2."
  )
  assert.equal(
    h({ gaps: [{ kind: 'board' }, { kind: 'jobs', profile: 'ops' }, { kind: 'gateway', profile: 'dev' }] }),
    "Can't reach the board, ops job state and dev, so this may not be everything."
  )
  assert.equal(h({ items: bots(null), gaps: [{ kind: 'board' }] }), "Can't reach the board; 1 thing needs you.")
})

test('property: never "Nothing needs you" while any source is down', () => {
  const r = prng(7)
  const allGaps: SourceGap[] = [
    { kind: 'board' },
    { kind: 'jobs', profile: 'ops' },
    { kind: 'gateway', profile: 'librarian' }
  ]
  for (let i = 0; i < 300; i++) {
    const gaps = allGaps.filter(() => r() < 0.5)
    if (gaps.length === 0) continue
    const n = Math.floor(r() * 4)
    const s = h({
      items: Array.from({ length: n }, () => ({ bot: r() < 0.5 ? 'ops' : null })),
      quietNotes: r() < 0.5 ? [scout] : [],
      gaps,
      lastVisitAt: r() < 0.5 ? SEVEN_OH_TWO : null,
      cardsDoneSince: Math.floor(r() * 3)
    })
    assert.doesNotMatch(s, /Nothing needs you/)
    assert.match(s, /^Can't reach /)
  }
})

test('bot display names are capitalized', () => {
  assert.equal(botDisplayName('librarian'), 'Librarian')
  assert.equal(botDisplayName('default'), 'Default')
  assert.equal(botDisplayName(''), '')
})

test('since line: "Since you were here at 7:02 AM · 1 new decision · 2 new reports · 3 cards done"', () => {
  const s = sinceLastVisit({
    lastVisitAt: SEVEN_OH_TWO,
    items: [{ since: SEVEN_OH_TWO + 10 }, { since: SEVEN_OH_TWO - 10 }],
    reports: [{ delivered_at: SEVEN_OH_TWO + 1 }, { delivered_at: SEVEN_OH_TWO + 2 }, { delivered_at: 1 }],
    recentDone: [
      { completed_at: SEVEN_OH_TWO + 1 },
      { completed_at: SEVEN_OH_TWO + 2 },
      { completed_at: SEVEN_OH_TWO + 3 },
      { completed_at: SEVEN_OH_TWO }
    ]
  })
  assert.deepEqual(s, { at: SEVEN_OH_TWO, newDecisions: 1, newReports: 2, cardsDone: 3 })
  assert.equal(sinceLine(s, NOW, TZ), 'Since you were here at 7:02 AM · 1 new decision · 2 new reports · 3 cards done')
})

test('since line: zero parts dropped, plurals, and omitted with no last visit', () => {
  assert.equal(
    sinceLine({ at: SEVEN_OH_TWO, newDecisions: 2, newReports: 0, cardsDone: 1 }, NOW, TZ),
    'Since you were here at 7:02 AM · 2 new decisions · 1 card done'
  )
  assert.equal(
    sinceLine({ at: SEVEN_OH_TWO, newDecisions: 0, newReports: 1, cardsDone: 0 }, NOW, TZ),
    'Since you were here at 7:02 AM · 1 new report'
  )
  assert.equal(
    sinceLine({ at: SEVEN_OH_TWO, newDecisions: 0, newReports: 0, cardsDone: 0 }, NOW, TZ),
    'Since you were here at 7:02 AM'
  )
  assert.equal(sinceLastVisit({ lastVisitAt: null, items: [], reports: [], recentDone: [] }), null)
  assert.equal(sinceLine(null, NOW, TZ), null)
})

test('fixture: the busy frame headline and since line', () => {
  const s = guardSummary(readJson('tests/ts/fixtures/summary.sample.json')).value
  assert.ok(s)
  const out = classify({
    now: NOW,
    cards: s.kanban.cards,
    cron: s.cron,
    waiting: [],
    reports: [],
    state: { snoozes: [], archived: [] }
  })
  const since = sinceLastVisit({
    lastVisitAt: SEVEN_OH_TWO,
    items: out.needsYou,
    reports: out.reports,
    recentDone: s.kanban.recent_done
  })
  assert.equal(
    headline({
      items: out.needsYou,
      quietNotes: out.inFlightNotes,
      gaps: [],
      lastVisitAt: SEVEN_OH_TWO,
      cardsDoneSince: since?.cardsDone ?? null,
      now: NOW,
      tz: TZ
    }),
    '5 things need you. Librarian is waiting on 3.'
  )
  assert.equal(sinceLine(since, NOW, TZ), 'Since you were here at 7:02 AM · 3 new decisions · 3 cards done')
})

test('a partial first load shows no headline, no badge and no calm empty state until every source settles', () => {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value
  assert.ok(summary !== null)
  const empty = { ...summary, kanban: { ...summary.kanban, cards: [] }, cron: [] }
  const base = { now: NOW, tz: TZ, lastVisitAt: null, filter: { bot: null, query: '' } }
  const gateway = { at: NOW, profiles: [] }
  const state = {
    ok: true,
    response: { ok: true, label: null, state: { version: 1, snoozes: [], archived: [], last_visit_at: null } }
  }
  const src = { ok: true as const, summary: empty, at: NOW }
  for (const partial of [
    { summary: src, state: null, gateway: null },
    { summary: src, state, gateway: null },
    { summary: null, state, gateway }
  ]) {
    const m = buildPage({ ...base, ...partial })
    assert.equal(m.loading, true)
    assert.equal(m.headline, '')
    assert.equal(m.needsYouEmpty, false)
  }
  const done = buildPage({ ...base, summary: src, state, gateway })
  assert.equal(done.loading, false)
  assert.match(done.headline, /^Nothing needs you/)
  assert.equal(done.needsYouEmpty, true)
})

test('unreadable or pending saved state qualifies the totals, and unreadable state is a headline gap', () => {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value
  assert.ok(summary !== null)
  const empty = { ...summary, kanban: { ...summary.kanban, cards: [] }, cron: [] }
  const base = { now: NOW, tz: TZ, lastVisitAt: null, filter: { bot: null, query: '' } }
  const gateway = { at: NOW, profiles: [] }
  const src = { ok: true as const, summary: empty, at: NOW }
  const stateOf = (ok: boolean) => ({
    ok,
    response: {
      ok,
      label: ok ? null : 'saved state unreadable',
      state: { version: 1, snoozes: [], archived: [], last_visit_at: null }
    }
  })
  const healthy = buildPage({ ...base, summary: src, state: stateOf(true), gateway })
  assert.doesNotMatch(healthy.totals ?? '', /Counts may be incomplete/)
  const failed = buildPage({ ...base, summary: src, state: stateOf(false), gateway })
  assert.match(failed.totals ?? '', /Counts may be incomplete\.$/)
  assert.doesNotMatch(failed.headline, /^Nothing needs you/)
  assert.match(failed.headline, /saved state/)
  const pending = buildPage({ ...base, summary: src, state: null, gateway })
  assert.match(pending.totals ?? '', /Counts may be incomplete\.$/)
})

test('decision 2: a missing jobs.json is "no scheduled jobs" (healthy); an unreadable one is "job state unavailable" and never healthy', () => {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value
  assert.ok(summary !== null)
  const base = { now: NOW, tz: TZ, lastVisitAt: null, filter: { bot: null, query: '' } }
  const gateway = { at: NOW, profiles: [] }
  const state = {
    ok: true,
    response: { ok: true, label: null, state: { version: 1, snoozes: [], archived: [], last_visit_at: null } }
  }
  const page = (cronState: 'no_jobs' | 'unreadable') =>
    buildPage({
      ...base,
      state,
      gateway,
      summary: {
        ok: true as const,
        at: NOW,
        summary: {
          ...summary,
          kanban: { ...summary.kanban, cards: [] },
          cron: [
            {
              profile: 'dev',
              state: cronState,
              error: cronState === 'unreadable' ? 'jobs.json unreadable: bad JSON' : null,
              jobs: []
            }
          ]
        }
      }
    })
  const missing = page('no_jobs')
  assert.match(missing.headline, /^Nothing needs you/)
  assert.equal(missing.bots.find(b => b.bot === 'dev')?.cron, 'no scheduled jobs')
  const corrupt = page('unreadable')
  assert.doesNotMatch(corrupt.headline, /Nothing needs you/)
  assert.equal(corrupt.bots.find(b => b.bot === 'dev')?.cron, 'job state unavailable')
})
