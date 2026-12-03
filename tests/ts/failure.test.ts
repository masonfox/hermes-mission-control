import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  classifyFailure,
  DAY,
  failureStreak,
  isFailingStatus,
  isStale,
  KIND_ORDER,
  sortNeedsYou
} from '../../src/core/failure.ts'
import { job, NOW } from './helpers.ts'

const TEN_MIN = 600
const WEEK = 7 * DAY

test('10-minute job, streak 1 => quiet', () => {
  assert.equal(classifyFailure(job({ interval_seconds: TEN_MIN, last_status: 'error', failure_streak: 1 })), 'quiet')
})

test('10-minute job, streak 2 => needs you', () => {
  assert.equal(
    classifyFailure(job({ interval_seconds: TEN_MIN, last_status: 'error', failure_streak: 2 })),
    'needs-you'
  )
})

test('240-minute job, streak 1 => quiet; streak 3 => needs you', () => {
  assert.equal(classifyFailure(job({ interval_seconds: 14400, last_status: 'error', failure_streak: 1 })), 'quiet')
  assert.equal(classifyFailure(job({ interval_seconds: 14400, last_status: 'error', failure_streak: 3 })), 'needs-you')
})

test('daily job, streak 1 => needs you at once', () => {
  assert.equal(classifyFailure(job({ interval_seconds: DAY, last_status: 'error', failure_streak: 1 })), 'needs-you')
})

test('just under a day is still frequent', () => {
  assert.equal(classifyFailure(job({ interval_seconds: DAY - 1, last_status: 'error', failure_streak: 1 })), 'quiet')
})

test('weekly job, streak 1 => needs you', () => {
  assert.equal(classifyFailure(job({ interval_seconds: WEEK, last_status: 'error', failure_streak: 1 })), 'needs-you')
})

test('once job (interval null) counts as >= 24 h', () => {
  const once = job({
    schedule: { kind: 'once', minutes: null, expr: null, run_at: NOW, display: 'once' },
    interval_seconds: null,
    last_status: 'error',
    failure_streak: 1
  })
  assert.equal(classifyFailure(once), 'needs-you')
})

test('delivery_failed with streak 0 counts as streak 1: quiet on a frequent job, needs you on a daily job', () => {
  const frequent = job({ interval_seconds: TEN_MIN, last_status: 'delivery_failed', failure_streak: 0 })
  assert.equal(failureStreak(frequent), 1)
  assert.equal(classifyFailure(frequent), 'quiet')
  assert.equal(classifyFailure({ ...frequent, interval_seconds: DAY }), 'needs-you')
})

test('delivery_failed keeps a higher stored streak; error with a stored streak of 0 still counts once', () => {
  assert.equal(failureStreak(job({ last_status: 'delivery_failed', failure_streak: 3 })), 3)
  assert.equal(failureStreak(job({ last_status: 'error', failure_streak: 0 })), 1)
})

test('non-failing statuses are never failures, whatever the stored streak', () => {
  for (const s of ['ok', 'cancelled', 'blocked_config', 'delivery_queued', null]) {
    assert.equal(isFailingStatus(s), false)
    assert.equal(classifyFailure(job({ last_status: s, failure_streak: 5, interval_seconds: DAY })), 'none')
  }
  assert.equal(isFailingStatus('error'), true)
  assert.equal(isFailingStatus('delivery_failed'), true)
})

test('stale is strictly more than 48 hours', () => {
  assert.equal(isStale(NOW - 48 * 3600, NOW), false)
  assert.equal(isStale(NOW - 48 * 3600 - 1, NOW), true)
})

test('ordering: type order, then stale first, then oldest first', () => {
  const items = [
    { key: 'f', kind: 'failed' as const, since: NOW - 10 * DAY },
    { key: 'd1', kind: 'decision' as const, since: NOW - DAY },
    { key: 'r', kind: 'review' as const, since: NOW - 100 },
    { key: 'd5', kind: 'decision' as const, since: NOW - 5 * DAY },
    { key: 'a', kind: 'approval' as const, since: NOW - 60 },
    { key: 'c', kind: 'clarify' as const, since: NOW - 60 },
    { key: 'd2', kind: 'decision' as const, since: NOW - 2 * DAY + 60 }
  ]
  assert.deepEqual(
    sortNeedsYou(items, NOW).map(i => i.key),
    ['d5', 'd2', 'd1', 'a', 'c', 'r', 'f']
  )
  assert.deepEqual(KIND_ORDER, ['decision', 'approval', 'clarify', 'review', 'failed'])
})

test('spec ordering: a 5-day and a 1-day decision => 5-day first', () => {
  const out = sortNeedsYou(
    [
      { key: 'one', kind: 'decision' as const, since: NOW - DAY },
      { key: 'five', kind: 'decision' as const, since: NOW - 5 * DAY }
    ],
    NOW
  )
  assert.equal(out[0]?.key, 'five')
})
