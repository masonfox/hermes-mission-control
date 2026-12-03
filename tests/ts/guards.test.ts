import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import {
  guardActiveList,
  guardApprovalPending,
  guardClarifyEvent,
  guardCronJob,
  guardInboxList,
  guardKanban,
  guardList,
  guardNeedsYouCard,
  guardStateFile,
  guardStateResponse,
  guardSummary,
  guardTranscript,
  latestAssistantText
} from '../../src/core/guards.ts'
import { job, readJson } from './helpers.ts'

const LOCAL = 'tests/ts/fixtures'
const SHARED = 'tests/fixtures'

test('the local summary fixture parses and drops exactly the invalid card and job', () => {
  const r = guardSummary(readJson(`${LOCAL}/summary.sample.json`))
  assert.ok(r.value)
  assert.equal(r.dropped, 2)
  assert.equal(r.value.kanban.ok, true)
  assert.deepEqual(
    r.value.kanban.cards.map(c => c.id),
    ['t_3b3fb006', 't_01c3db15', 't_a1b2c3d4', 't_cap00001', 't_5d2a9f17']
  )
  assert.equal(r.value.kanban.totals.done, 101)
  assert.equal(r.value.kanban.bots.ops?.active[0]?.id, 't_8e41c2a0')
  assert.deepEqual(
    r.value.cron.map(p => [p.profile, p.state, p.jobs.length]),
    [
      ['default', 'ok', 1],
      ['ops', 'ok', 1],
      ['dev', 'no_jobs', 0],
      ['librarian', 'ok', 1]
    ]
  )
  assert.deepEqual(r.value.profiles, ['default', 'dev', 'librarian', 'ops'])
})

test('the local state fixture parses; an invalid snooze is dropped and counted', () => {
  const r = guardStateResponse(readJson(`${LOCAL}/state.sample.json`))
  assert.equal(r.value.ok, true)
  assert.equal(r.dropped, 1)
  assert.equal(r.value.state.snoozes.length, 2)
  assert.deepEqual(r.value.state.archived, ['report:default:20261202_070000_abcd'])
  assert.equal(r.value.state.last_visit_at, 1796302920)
})

test('shared fixtures from the backend (when present) pass the guards without throwing', () => {
  for (const name of ['summary.sample.json', 'state.sample.json']) {
    const path = `${SHARED}/${name}`
    if (!existsSync(path)) continue
    const raw = readJson(path)
    if (name.startsWith('summary')) {
      const r = guardSummary(raw)
      assert.ok(r.value, `${path} is a summary`)
      assert.equal(r.value.version, 1)
      // The backend's own output must be fully valid: nothing dropped.
      assert.equal(r.dropped, 0, `${path} dropped items`)
      assert.equal(r.value.kanban.ok, true)
      const rawCards = (raw as { kanban: { cards: unknown[] } }).kanban.cards
      assert.equal(r.value.kanban.cards.length, rawCards.length)
    } else {
      const raw2 = raw as { state?: unknown }
      const r = raw2.state === undefined ? guardStateFile(raw) : guardStateResponse(raw)
      assert.equal(r.dropped, 0, `${path} dropped items`)
    }
  }
})

test('guards never throw on garbage', () => {
  const junk: unknown[] = [null, undefined, 0, 'x', [], {}, [1, 2], { kanban: 5 }, { version: 1 }, Number.NaN]
  for (const j of junk) {
    guardSummary(j)
    guardKanban(j)
    guardStateResponse(j)
    guardStateFile(j)
    guardInboxList(j, 'ops')
    guardActiveList(j)
    guardApprovalPending(j)
    guardClarifyEvent(j)
    guardTranscript(j)
    guardCronJob(j)
    guardNeedsYouCard(j)
  }
  assert.equal(guardSummary(null).value, null)
  assert.equal(guardStateResponse('nope').value.ok, false)
  assert.deepEqual(guardStateResponse('nope').value.state.snoozes, [])
})

test('a kanban payload with ok=false is an empty labeled gap', () => {
  const r = guardKanban({ ok: false, error: 'kanban.db not found', cards: [{ id: 'x' }] })
  assert.equal(r.value.ok, false)
  assert.equal(r.value.error, 'kanban.db not found')
  assert.deepEqual(r.value.cards, [])
  assert.equal(r.value.totals.done, 0)
})

test('unreadable totals turn the board into a gap instead of fabricated zeros', () => {
  const r = guardKanban({ ok: true, cards: [], bots: {}, totals: { running: 'a' }, recent_done: [] })
  assert.equal(r.value.ok, false)
  assert.equal(r.dropped, 1)
})

test('a card missing a required field is dropped; wrong-typed nullable fields read as null', () => {
  assert.equal(guardNeedsYouCard({ id: 't_1', title: 'x', status: 'blocked' }), null)
  const c = guardNeedsYouCard({ id: 't_1', title: 'x', status: 'blocked', since: 1, assignee: 5, reason: {} })
  assert.ok(c)
  assert.equal(c.assignee, null)
  assert.equal(c.reason, null)
})

test('cron jobs need their required fields', () => {
  assert.ok(guardCronJob(job()))
  assert.equal(guardCronJob({ ...job(), failure_streak: -1 }), null)
  assert.equal(guardCronJob({ ...job(), schedule: null }), null)
  assert.equal(guardCronJob({ ...job(), enabled: 'yes' }), null)
})

test('guardList counts what it drops', () => {
  const r = guardList([1, 'a', 2, null], v => (typeof v === 'number' ? v : null))
  assert.deepEqual(r, { value: [1, 2], dropped: 2 })
  assert.deepEqual(
    guardList('no', () => 1),
    { value: [], dropped: 0, invalid: true }
  )
})

test('inbox.list items get the profile and keep the contract fields', () => {
  const r = guardInboxList(
    {
      items: [
        {
          session_id: 's1',
          job_id: 'j1',
          job_name: 'Daily Executive Briefing',
          delivered_at: 1796302800.5,
          preview: 'Top items',
          unread: true,
          running: false
        },
        { session_id: 's2', job_id: 'j1' }
      ],
      unread_count: 1
    },
    'default'
  )
  assert.equal(r.dropped, 1)
  assert.deepEqual(r.value[0], {
    profile: 'default',
    session_id: 's1',
    job_id: 'j1',
    job_name: 'Daily Executive Briefing',
    delivered_at: 1796302800.5,
    preview: 'Top items',
    unread: true,
    running: false
  })
})

test('session.active_list rows keep known statuses only; malformed rows (incl. missing or non-string status) count as dropped', () => {
  const r = guardActiveList({
    sessions: [
      { id: 'a', title: 'Chat', source: 'desktop', status: 'waiting', last_active: 5, started_at: 1, message_count: 3 },
      { id: 'b', status: 'sleeping' },
      { id: 42, status: 'waiting' },
      { id: 'c', status: 'idle', title: null, model: 'x' },
      { id: 'd' },
      { id: 'e', status: 42 },
      { id: 'f', status: '' },
      { id: 'g', status: null }
    ]
  })
  assert.equal(r.dropped, 5)
  assert.deepEqual(
    r.value.map(s => [s.id, s.status, s.title]),
    [
      ['a', 'waiting', 'Chat'],
      ['c', 'idle', null]
    ]
  )
  assert.equal(r.value[0]?.message_count, 3)
  assert.equal(r.value[1]?.model, 'x')
})

test('approval.pending entries and clarify.request payloads', () => {
  const a = guardApprovalPending({
    approvals: [
      { request_id: 'r1', command: 'rm -rf ***', description: 'Clean up', choices: ['once', 'deny'] },
      { command: 'x' }
    ]
  })
  assert.equal(a.dropped, 1)
  assert.deepEqual(a.value[0], {
    request_id: 'r1',
    command: 'rm -rf ***',
    description: 'Clean up',
    choices: ['once', 'deny'],
    allow_permanent: false
  })
  const c = guardClarifyEvent({
    kind: 'clarify',
    prompt_id: 'p1',
    execution_generation: 2,
    question: 'Which branch?',
    choices: ['main', 'dev'],
    multi_select: false
  })
  assert.equal(c?.question, 'Which branch?')
  assert.equal(guardClarifyEvent({ kind: 'approval', prompt_id: 'p1', question: 'x' }), null)
})

test('session.transcript and the latest assistant text', () => {
  const r = guardTranscript({
    session_id: 's1',
    rows: [
      { role: 'user', text: 'run it' },
      { role: 'assistant', text: 'First draft', timestamp: 1 },
      { role: 'assistant', text: 'Summary of compaction', row_kind: 'compaction' },
      { role: 'assistant', text: '   ' },
      { text: 'no role' }
    ],
    next_cursor: null
  })
  assert.ok(r.value)
  assert.equal(r.dropped, 1)
  assert.equal(latestAssistantText(r.value.rows), 'First draft')
  const latestFirst = [
    { role: 'assistant', text: 'Newest' },
    { role: 'assistant', text: 'Older' }
  ]
  assert.equal(latestAssistantText(latestFirst, 'latest'), 'Newest')
  assert.equal(latestAssistantText([]), null)
})
