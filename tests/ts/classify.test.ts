import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import type { ClassifyInput } from '../../src/core/classify.ts'
import { cardItemCount, classify, FAILED_RUN_MATCH_SECONDS, isNeedsYouCard, itemKeys } from '../../src/core/classify.ts'
import { classifyFailure, DAY } from '../../src/core/failure.ts'
import type { InboxItem, WaitingSession } from '../../src/core/gateway-types.ts'
import { guardStateResponse, guardSummary } from '../../src/core/guards.ts'
import { totalsLine } from '../../src/core/totals.ts'
import type { CronJob, CronProfile, NeedsYouCard, Snooze } from '../../src/core/types.ts'
import { card, cronProfile, job, NOW, pick, prng, readJson, report, waiting } from './helpers.ts'

function input(over: Partial<ClassifyInput> = {}): ClassifyInput {
  return { now: NOW, cards: [], cron: [], waiting: [], reports: [], state: { snoozes: [], archived: [] }, ...over }
}

function kinds(over: Partial<ClassifyInput>): string[] {
  return classify(input(over)).needsYou.map(i => `${i.kind}:${i.key}`)
}

// ── One test per row of the inclusion table (proposal DONE MEANS 4) ──

test('IN: blocked needs_input => Decision', () => {
  assert.deepEqual(kinds({ cards: [card({ id: 't_1', block_kind: 'needs_input' })] }), ['decision:card:t_1'])
})

test('IN: blocked capability => Decision in the fallback form (no buttons without an ask block)', () => {
  const out = classify(input({ cards: [card({ id: 't_1', block_kind: 'capability', reason: 'Run brew. No sudo.' })] }))
  const item = out.needsYou[0]
  assert.equal(item?.kind, 'decision')
  assert.ok(item?.kind === 'decision' && item.ask.kind === 'free-text' && item.ask.question === 'Run brew.')
})

test('IN: blocked untyped (legacy) => Decision in the fallback form', () => {
  const out = classify(input({ cards: [card({ id: 't_1', block_kind: null, reason: 'Preview done. Approve?' })] }))
  const item = out.needsYou[0]
  assert.ok(item?.kind === 'decision' && item.ask.kind === 'free-text')
})

test('OUT: blocked dependency', () => {
  assert.deepEqual(kinds({ cards: [card({ block_kind: 'dependency' })] }), [])
})

test('OUT: blocked transient', () => {
  assert.deepEqual(kinds({ cards: [card({ block_kind: 'transient' })] }), [])
})

test('OUT: scheduled card', () => {
  assert.deepEqual(kinds({ cards: [card({ status: 'scheduled', block_kind: null })] }), [])
})

test('OUT: non-blocked cards (todo with a stale needs_input kind, running, ready, done)', () => {
  for (const status of ['todo', 'running', 'ready', 'done', 'triage', 'archived']) {
    assert.deepEqual(kinds({ cards: [card({ status, block_kind: 'needs_input' })] }), [], status)
  }
})

test('OUT: unknown block kinds', () => {
  assert.deepEqual(kinds({ cards: [card({ block_kind: 'something_new' })] }), [])
})

test('IN: review card => Review item with the summary recommendation', () => {
  const out = classify(
    input({
      cards: [
        card({
          id: 't_r',
          status: 'review',
          block_kind: null,
          reason: 'short',
          review_summary_full: 'RECOMMEND: accept\nDone.'
        })
      ]
    })
  )
  const item = out.needsYou[0]
  assert.ok(item?.kind === 'review')
  assert.equal(item.recommendation, 'accept')
  assert.equal(item.summary, 'Done.')
})

test('IN: pending approval => Approval item per request, keyed by profile/session/request', () => {
  const w = waiting({
    approvals: [
      { request_id: 'r1', command: 'rm x', description: '', choices: ['once', 'deny'], allow_permanent: false },
      { request_id: 'r2', command: 'rm y', description: '', choices: ['once', 'deny'], allow_permanent: false }
    ]
  })
  const out = classify(input({ waiting: [w] }))
  assert.deepEqual(
    out.needsYou.map(i => i.key),
    ['approval:ops:s_live_1:r1', 'approval:ops:s_live_1:r2']
  )
  assert.equal(out.needsYou[0]?.since, NOW - 600)
  assert.equal(out.needsYou[0]?.bot, 'ops')
})

test('IN: a waiting session with no approval => Clarify item (question only when an event was seen)', () => {
  const plain = classify(input({ waiting: [waiting({ approvals: [] })] })).needsYou[0]
  assert.ok(plain?.kind === 'clarify')
  assert.equal(plain.key, 'clarify:ops:s_live_1:waiting')
  assert.equal(plain.question, null)
  // Approvals unknown (the lookup failed): no fabricated Clarify item unless a clarify event was seen.
  assert.deepEqual(classify(input({ waiting: [waiting({ approvals: null })] })).needsYou, [])
  const withEvent = classify(
    input({
      waiting: [
        waiting({
          clarify: {
            kind: 'clarify',
            prompt_id: 'p',
            execution_generation: 1,
            question: ' Which branch? ',
            choices: [],
            multi_select: false
          }
        })
      ]
    })
  ).needsYou[0]
  assert.ok(withEvent?.kind === 'clarify' && withEvent.question === 'Which branch?')
  // An observed clarify event still justifies the item while the approval lookup is unknown.
  const event = {
    kind: 'clarify' as const,
    prompt_id: 'p',
    execution_generation: 1,
    question: 'Which disk?',
    choices: [],
    multi_select: false
  }
  const unknownWithEvent = classify(input({ waiting: [waiting({ approvals: null, clarify: event })] })).needsYou[0]
  assert.ok(unknownWithEvent?.kind === 'clarify' && unknownWithEvent.question === 'Which disk?')
})

test('OUT: sessions that are not waiting', () => {
  for (const status of ['working', 'starting', 'idle'] as const) {
    const w = waiting()
    assert.deepEqual(kinds({ waiting: [{ ...w, session: { ...w.session, status } }] }), [])
  }
})

test('waiting-since falls back from last_active to started_at to now', () => {
  const w = waiting()
  const a = classify(input({ waiting: [{ ...w, session: { ...w.session, last_active: null } }] })).needsYou[0]
  assert.equal(a?.since, NOW - 1200)
  const b = classify(input({ waiting: [{ ...w, session: { ...w.session, last_active: null, started_at: null } }] }))
    .needsYou[0]
  assert.equal(b?.since, NOW)
})

test('IN: failed job at the threshold => Failed item; below => quiet note only (never both)', () => {
  const at = job({ id: 'j_at', last_status: 'error', failure_streak: 2 })
  const below = job({ id: 'j_below', last_status: 'error', failure_streak: 1 })
  const out = classify(input({ cron: [cronProfile('ops', [at, below])] }))
  assert.deepEqual(
    out.needsYou.map(i => i.key),
    ['job:ops:j_at']
  )
  assert.deepEqual(
    out.inFlightNotes.map(n => n.key),
    ['job:ops:j_below']
  )
  assert.equal(out.inFlightNotes[0]?.failedAt, below.last_run_at)
  assert.equal(out.inFlightNotes[0]?.nextRunAt, below.next_run_at)
})

test('IN: daily job failing once => Failed item', () => {
  const daily = job({ id: 'j_daily', interval_seconds: DAY, last_status: 'error', failure_streak: 1 })
  const out = classify(input({ cron: [cronProfile('default', [daily])] }))
  assert.equal(out.needsYou[0]?.kind, 'failed')
  assert.equal(out.inFlightNotes.length, 0)
})

test('a successful run clears both homes', () => {
  const ok = job({ last_status: 'ok', failure_streak: 0 })
  const out = classify(input({ cron: [cronProfile('ops', [ok])] }))
  assert.equal(out.needsYou.length + out.inFlightNotes.length, 0)
})

test('the same card twice appears once', () => {
  const c = card({ id: 't_dup' })
  assert.deepEqual(kinds({ cards: [c, { ...c, title: 'other' }] }), ['decision:card:t_dup'])
})

test('snoozed items are excluded and returned separately; expired snoozes do nothing', () => {
  const snoozes: Snooze[] = [
    { key: 'card:t_s', until: NOW + 60 },
    { key: 'card:t_e', until: NOW },
    { key: 'job:ops:j_at', until: NOW + 60 }
  ]
  const out = classify(
    input({
      cards: [card({ id: 't_s' }), card({ id: 't_e' })],
      cron: [cronProfile('ops', [job({ id: 'j_at', last_status: 'error', failure_streak: 2 })])],
      state: { snoozes, archived: [] }
    })
  )
  assert.deepEqual(
    out.needsYou.map(i => i.key),
    ['card:t_e']
  )
  assert.deepEqual(
    out.snoozed.map(i => i.key),
    ['card:t_s', 'job:ops:j_at']
  )
})

test('stale marking on items', () => {
  const out = classify(input({ cards: [card({ id: 't_old', since: NOW - 5 * DAY }), card({ id: 't_new' })] }))
  assert.deepEqual(
    out.needsYou.map(i => [i.key, i.stale]),
    [
      ['card:t_old', true],
      ['card:t_new', false]
    ]
  )
})

// ── Reports ──

test('reports: unread first, newest first; archived separate', () => {
  const out = classify(
    input({
      reports: [
        report({ session_id: 'read-new', unread: false, delivered_at: NOW - 10 }),
        report({ session_id: 'unread-old', unread: true, delivered_at: NOW - 5000 }),
        report({ session_id: 'unread-new', unread: true, delivered_at: NOW - 100 }),
        report({ session_id: 'read-old', unread: false, delivered_at: NOW - 9000 }),
        report({ session_id: 'arch', unread: false, delivered_at: NOW - 50 })
      ],
      state: { snoozes: [], archived: ['report:default:arch'] }
    })
  )
  assert.deepEqual(
    out.reports.map(r => r.session_id),
    ['unread-new', 'unread-old', 'read-new', 'read-old']
  )
  assert.deepEqual(
    out.archivedReports.map(r => r.session_id),
    ['arch']
  )
})

test('reports: the failed run of a failing job is excluded (within 120 s of last_run_at, either side)', () => {
  const failing = job({ id: 'j_f', last_status: 'error', failure_streak: 1, last_run_at: NOW - 3600 })
  const out = classify(
    input({
      cron: [cronProfile('ops', [failing])],
      reports: [
        report({ profile: 'ops', session_id: 'failed-run', job_id: 'j_f', delivered_at: NOW - 3600 + 90 }),
        report({
          profile: 'ops',
          session_id: 'edge',
          job_id: 'j_f',
          delivered_at: NOW - 3600 - FAILED_RUN_MATCH_SECONDS
        }),
        report({ profile: 'ops', session_id: 'older-run', job_id: 'j_f', delivered_at: NOW - 3 * 3600 }),
        report({ profile: 'default', session_id: 'other-profile', job_id: 'j_f', delivered_at: NOW - 3600 })
      ]
    })
  )
  assert.deepEqual(out.failedRunReports.map(r => r.session_id).sort(), ['edge', 'failed-run'])
  assert.deepEqual(out.reports.map(r => r.session_id).sort(), ['older-run', 'other-profile'])
  assert.deepEqual(
    out.inFlightNotes.map(n => n.key),
    ['job:ops:j_f']
  )
})

test('reports: a job that recovered keeps its report', () => {
  const ok = job({ id: 'j_ok', last_status: 'ok', last_run_at: NOW - 3600 })
  const out = classify(
    input({
      cron: [cronProfile('ops', [ok])],
      reports: [report({ profile: 'ops', job_id: 'j_ok', delivered_at: NOW - 3600 })]
    })
  )
  assert.equal(out.reports.length, 1)
})

test('fixture: the sample summary classifies as the round-2 busy frame', () => {
  const s = guardSummary(readJson('tests/ts/fixtures/summary.sample.json')).value
  assert.ok(s)
  const out = classify(input({ cards: s.kanban.cards, cron: s.cron }))
  assert.deepEqual(
    out.needsYou.map(i => `${i.kind}:${i.key}`),
    [
      'decision:card:t_3b3fb006',
      'decision:card:t_01c3db15',
      'decision:card:t_a1b2c3d4',
      'decision:card:t_cap00001',
      'review:card:t_5d2a9f17'
    ]
  )
  assert.deepEqual(
    out.inFlightNotes.map(n => n.key),
    ['job:ops:a1b2c3d4e5f6']
  )
  const state = guardStateResponse(readJson('tests/ts/fixtures/state.sample.json')).value.state
  const snoozed = classify(input({ cards: s.kanban.cards, cron: s.cron, state }))
  assert.deepEqual(
    snoozed.snoozed.map(i => i.key),
    ['card:t_a1b2c3d4']
  )
  assert.equal(cardItemCount(snoozed.needsYou), 4)
})

// ── Property: one event, one home ──

const STATUSES = ['blocked', 'review', 'todo', 'running', 'ready', 'scheduled', 'done', 'triage']
const KINDS = ['needs_input', 'capability', null, 'dependency', 'transient']
const JOB_STATUSES = ['ok', 'error', 'delivery_failed', 'cancelled', 'blocked_config', 'delivery_queued', null]
const PROFILES = ['default', 'ops', 'dev', 'librarian']
const INTERVALS = [600, 3600, 14400, DAY, 7 * DAY, null]

function randomWorld(seed: number): ClassifyInput {
  const r = prng(seed)
  const cards: NeedsYouCard[] = []
  const nCards = Math.floor(r() * 12)
  for (let i = 0; i < nCards; i++) {
    const c = card({
      id: `t_${seed}_${i}`,
      status: pick(r, STATUSES),
      block_kind: pick(r, KINDS),
      assignee: pick(r, [...PROFILES, null]),
      since: NOW - Math.floor(r() * 10 * DAY)
    })
    cards.push(c)
    if (r() < 0.15) cards.push({ ...c, title: 'duplicate' })
  }
  const cron: CronProfile[] = []
  const reports: InboxItem[] = []
  for (const profile of PROFILES) {
    const jobs: CronJob[] = []
    const nJobs = Math.floor(r() * 4)
    for (let j = 0; j < nJobs; j++) {
      const lastRun = NOW - Math.floor(r() * 2 * DAY)
      const jb = job({
        id: `j_${profile}_${j}`,
        last_status: pick(r, JOB_STATUSES),
        failure_streak: Math.floor(r() * 4),
        interval_seconds: pick(r, INTERVALS),
        last_run_at: r() < 0.1 ? null : lastRun
      })
      jobs.push(jb)
      const nReports = Math.floor(r() * 3)
      for (let k = 0; k < nReports; k++) {
        const nearRun = r() < 0.5
        reports.push(
          report({
            profile,
            session_id: `s_${profile}_${j}_${k}`,
            job_id: jb.id,
            unread: r() < 0.5,
            delivered_at: nearRun ? lastRun + Math.floor(r() * 300) - 150 : lastRun - 3600 * (1 + Math.floor(r() * 24))
          })
        )
      }
    }
    cron.push(cronProfile(profile, jobs))
  }
  const waitingList: WaitingSession[] = []
  const nWaiting = Math.floor(r() * 4)
  for (let i = 0; i < nWaiting; i++) {
    const w = waiting({ profile: pick(r, PROFILES) })
    const nApprovals = Math.floor(r() * 3)
    waitingList.push({
      ...w,
      session: { ...w.session, id: `s_live_${seed}_${i}`, status: pick(r, ['waiting', 'working', 'idle'] as const) },
      approvals:
        r() < 0.1
          ? null
          : Array.from({ length: nApprovals }, (_, k) => ({
              request_id: `r${k}`,
              command: 'x',
              description: '',
              choices: ['once', 'deny'],
              allow_permanent: false
            }))
    })
  }
  const allKeys = [
    ...cards.map(c => itemKeys.card(c.id)),
    ...cron.flatMap(p => p.jobs.map(j => itemKeys.job(p.profile, j.id)))
  ]
  const snoozes = allKeys.filter(() => r() < 0.2).map(key => ({ key, until: NOW + (r() < 0.5 ? 3600 : -3600) }))
  const archived = reports.filter(() => r() < 0.2).map(x => itemKeys.report(x.profile, x.session_id))
  return { now: NOW, cards, cron, waiting: waitingList, reports, state: { snoozes, archived } }
}

test('property: one event, one home (500 random worlds)', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const world = randomWorld(seed)
    const out = classify(world)
    const homes: Record<string, string[]> = {}
    const put = (home: string, key: string) => {
      homes[key] ??= []
      homes[key].push(home)
    }
    for (const i of out.needsYou) put('needsYou', i.key)
    for (const i of out.snoozed) put('snoozed', i.key)
    for (const n of out.inFlightNotes) put('inFlight', n.key)
    for (const x of out.reports) put('reports', itemKeys.report(x.profile, x.session_id))
    for (const x of out.archivedReports) put('archived', itemKeys.report(x.profile, x.session_id))

    // Nothing lives in two homes, and nothing appears twice in one.
    for (const [key, list] of Object.entries(homes)) assert.equal(list.length, 1, `seed ${seed}: ${key} in ${list}`)

    // Every eligible event has exactly one home; ineligible cards have none.
    for (const c of world.cards) {
      const key = itemKeys.card(c.id)
      assert.equal(key in homes, isNeedsYouCard(c), `seed ${seed}: ${key}`)
    }
    const failingJobs = new Map<string, CronJob>()
    for (const p of world.cron) {
      for (const j of p.jobs) {
        const key = itemKeys.job(p.profile, j.id)
        const cls = classifyFailure(j)
        assert.equal(key in homes, cls !== 'none', `seed ${seed}: ${key}`)
        if (cls === 'quiet') assert.deepEqual(homes[key], ['inFlight'])
        if (cls === 'needs-you') assert.ok(homes[key]?.[0] === 'needsYou' || homes[key]?.[0] === 'snoozed')
        if (cls !== 'none') failingJobs.set(`${p.profile}/${j.id}`, j)
      }
    }
    for (const w of world.waiting) {
      if (w.session.status !== 'waiting') continue
      const keys =
        w.approvals !== null && w.approvals.length > 0
          ? w.approvals.map(a => itemKeys.approval(w.profile, w.session.id, a.request_id))
          : w.approvals === null && w.clarify === null
            ? []
            : [itemKeys.clarify(w.profile, w.session.id)]
      for (const k of keys) assert.deepEqual(homes[k], ['needsYou'], `seed ${seed}: ${k}`)
    }
    // A failed run's report has no report home (its event is the job failure, which has its own home).
    for (const x of world.reports) {
      const key = itemKeys.report(x.profile, x.session_id)
      const j = failingJobs.get(`${x.profile}/${x.job_id}`)
      const failedRun = j !== undefined && j.last_run_at !== null && Math.abs(x.delivered_at - j.last_run_at) <= 120
      assert.equal(key in homes, !failedRun, `seed ${seed}: ${key}`)
    }
    // Snoozed items never show; only active snoozes hide.
    const active = new Set(world.state.snoozes.filter(s => s.until > NOW).map(s => s.key))
    for (const i of out.needsYou) assert.equal(active.has(i.key), false)
    for (const i of out.snoozed) assert.equal(active.has(i.key), true)
  }
})

test('shared backend fixture (when present): inclusion, failure homes and the totals agree', () => {
  const path = 'tests/fixtures/summary.sample.json'
  if (!existsSync(path)) return
  const s = guardSummary(readJson(path)).value
  assert.ok(s)
  const out = classify(input({ now: s.generated_at, cards: s.kanban.cards, cron: s.cron }))
  // The backend sends only person-blocked and review cards, so every card is a Needs-you item.
  assert.equal(cardItemCount(out.needsYou), s.kanban.cards.length)
  for (const p of s.cron) {
    for (const j of p.jobs) {
      const key = itemKeys.job(p.profile, j.id)
      const cls = classifyFailure(j)
      const inNeeds = out.needsYou.some(i => i.key === key)
      const inNotes = out.inFlightNotes.some(n => n.key === key)
      assert.equal(inNeeds, cls === 'needs-you', key)
      assert.equal(inNotes, cls === 'quiet', key)
    }
  }
  const line = totalsLine({ totals: s.kanban.totals, needsYou: out.needsYou, snoozed: out.snoozed })
  assert.equal(Number(/^(\d+) waiting on you/.exec(line)?.[1]), cardItemCount(out.needsYou))
})
