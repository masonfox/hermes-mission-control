import assert from 'node:assert/strict'
import { test } from 'node:test'
import { snoozeUntil, wallClock, zonedEpoch } from '../../src/core/snooze.ts'
import { formatClock } from '../../src/core/time.ts'
import { NOW, TZ } from './helpers.ts'

// NOW is Thursday 2026-12-03 12:00 PM in America/Chicago.
const at = (y: number, m: number, d: number, h: number, min: number) => zonedEpoch(y, m, d, h, min, TZ)

test('zonedEpoch round-trips wall-clock times (including a DST day)', () => {
  assert.equal(at(2026, 12, 3, 12, 0), NOW)
  const w = wallClock(at(2026, 3, 8, 9, 0), TZ)
  assert.deepEqual([w.m, w.d, w.h, w.min], [3, 8, 9, 0])
  const w2 = wallClock(at(2026, 11, 1, 9, 0), TZ)
  assert.deepEqual([w2.m, w2.d, w2.h, w2.min], [11, 1, 9, 0])
})

test('later today: now + 3 hours', () => {
  assert.equal(snoozeUntil('later-today', NOW, TZ), NOW + 3 * 3600)
  assert.equal(formatClock(snoozeUntil('later-today', NOW, TZ), NOW, TZ), '3:00 PM')
})

test('later today: capped at 11:59 PM', () => {
  const tenPm = at(2026, 12, 3, 22, 0)
  assert.equal(snoozeUntil('later-today', tenPm, TZ), at(2026, 12, 3, 23, 59))
  assert.equal(formatClock(snoozeUntil('later-today', tenPm, TZ), tenPm, TZ), '11:59 PM')
})

test('later today after 11:59 PM falls back to now + 3 hours (never in the past)', () => {
  const late = at(2026, 12, 3, 23, 59) + 30
  assert.equal(snoozeUntil('later-today', late, TZ), late + 3 * 3600)
})

test('tomorrow: 9:00 AM local the next day (month rollover too)', () => {
  assert.equal(snoozeUntil('tomorrow', NOW, TZ), at(2026, 12, 4, 9, 0))
  const lastOfMonth = at(2026, 11, 30, 20, 0)
  assert.equal(snoozeUntil('tomorrow', lastOfMonth, TZ), at(2026, 12, 1, 9, 0))
})

test('next week: Monday 9:00 AM; on a Monday, the following Monday', () => {
  assert.equal(snoozeUntil('next-week', NOW, TZ), at(2026, 12, 7, 9, 0))
  assert.equal(formatClock(snoozeUntil('next-week', NOW, TZ), NOW, TZ), 'Mon 9:00 AM')
  const monday = at(2026, 12, 7, 8, 0)
  assert.equal(snoozeUntil('next-week', monday, TZ), at(2026, 12, 14, 9, 0))
  const sunday = at(2026, 12, 6, 23, 0)
  assert.equal(snoozeUntil('next-week', sunday, TZ), at(2026, 12, 7, 9, 0))
})

test('every snooze is in the future and within the backend window (60 days)', () => {
  for (let h = 0; h < 24 * 7; h += 5) {
    const now = NOW + h * 3600
    for (const c of ['later-today', 'tomorrow', 'next-week'] as const) {
      const u = snoozeUntil(c, now, TZ)
      assert.ok(u > now, `${c} at +${h}h`)
      assert.ok(u <= now + 60 * 86400)
    }
  }
})
