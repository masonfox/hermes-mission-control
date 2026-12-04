import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatClock, formatDayClock, formatDuration, formatTime, localDay, waitText } from '../../src/core/time.ts'
import { NOW, prng, SEVEN_OH_TWO, TZ } from './helpers.ts'

const utc = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) / 1000
const H24 = /\b(1[3-9]|2[0-3]):\d\d\b/
const CLOCK = /^(?:(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat|[A-Z][a-z]{2} \d{1,2}) )?(?:[1-9]|1[0-2]):[0-5]\d (?:AM|PM)$/

test('same day: "7:02 AM" with no weekday and no leading zero', () => {
  assert.equal(formatClock(SEVEN_OH_TWO, NOW, TZ), '7:02 AM')
})

test('midnight and noon read 12:00 AM and 12:00 PM', () => {
  assert.equal(formatClock(utc(2026, 12, 3, 6), NOW, TZ), '12:00 AM')
  assert.equal(formatClock(utc(2026, 12, 3, 18), NOW, TZ), '12:00 PM')
  assert.equal(formatClock(utc(2026, 12, 3, 0), utc(2026, 12, 3, 1), 'UTC'), '12:00 AM')
  assert.equal(formatClock(utc(2026, 12, 3, 12), utc(2026, 12, 3, 1), 'UTC'), '12:00 PM')
})

test('the same instant across time zones', () => {
  assert.equal(formatClock(NOW, NOW, 'America/Chicago'), '12:00 PM')
  assert.equal(formatClock(NOW, NOW, 'UTC'), '6:00 PM')
  // 18:00 UTC is 3:00 AM the next day in Tokyo; still "today" relative to now in Tokyo.
  assert.equal(formatClock(NOW, NOW, 'Asia/Tokyo'), '3:00 AM')
  // An instant on Chicago's today can be another day in Tokyo.
  assert.equal(formatClock(utc(2026, 12, 3, 14), NOW, 'Asia/Tokyo'), 'Thu 11:00 PM')
})

test('another day shows the weekday: "Sun 6:00 PM", never "Sun 18:00"', () => {
  // Sunday 2026-12-06 6:00 PM in Chicago.
  assert.equal(formatClock(utc(2026, 12, 7, 0), NOW, TZ), 'Sun 6:00 PM')
  assert.equal(formatClock(utc(2026, 12, 2, 17), NOW, TZ), 'Wed 11:00 AM')
})

test('more than six days away shows month and day', () => {
  assert.equal(formatClock(utc(2026, 11, 21, 0), NOW, TZ), 'Nov 20 6:00 PM')
  assert.equal(formatClock(utc(2026, 12, 11, 15), NOW, TZ), 'Dec 11 9:00 AM')
})

test('DST fall-back: both 1:30 AMs read 1:30 AM; spring-forward skips 2 AM', () => {
  const day = utc(2026, 11, 1, 18)
  assert.equal(formatClock(utc(2026, 11, 1, 6, 30), day, TZ), '1:30 AM') // CDT
  assert.equal(formatClock(utc(2026, 11, 1, 7, 30), day, TZ), '1:30 AM') // CST
  const spring = utc(2027, 3, 14, 18)
  assert.equal(formatClock(utc(2027, 3, 14, 7, 59), spring, TZ), '1:59 AM')
  assert.equal(formatClock(utc(2027, 3, 14, 8, 0), spring, TZ), '3:00 AM')
  assert.equal(localDay(utc(2026, 11, 1, 6, 30), TZ), localDay(utc(2026, 11, 1, 7, 30), TZ))
})

test('an unknown time zone falls back instead of throwing', () => {
  assert.match(formatTime(NOW, 'Not/AZone'), /^\d{1,2}:\d\d (AM|PM)$/)
})

test('property: no formatter ever outputs a 24-hour clock, and every clock has AM or PM', () => {
  const r = prng(42)
  const zones = ['America/Chicago', 'UTC', 'Asia/Tokyo', 'Europe/Berlin', 'Australia/Lord_Howe', 'Asia/Kolkata']
  for (let i = 0; i < 3000; i++) {
    const at = Math.floor(utc(2020, 1, 1, 0) + r() * 10 * 365 * 86400)
    const now = at + Math.floor((r() - 0.5) * 20 * 86400)
    const tz = zones[i % zones.length]
    const s = formatClock(at, now, tz)
    assert.doesNotMatch(s, H24, s)
    assert.match(s, CLOCK, s)
    assert.match(formatTime(at, tz), /^(?:[1-9]|1[0-2]):[0-5]\d (?:AM|PM)$/)
  }
})

test('durations: compact m / h / d', () => {
  assert.equal(formatDuration(0), '1m')
  assert.equal(formatDuration(-30), '1m')
  assert.equal(formatDuration(59), '1m')
  assert.equal(formatDuration(12 * 60 + 59), '12m')
  assert.equal(formatDuration(3599), '59m')
  assert.equal(formatDuration(3600), '1h')
  assert.equal(formatDuration(4 * 3600 + 1800), '4h')
  assert.equal(formatDuration(86399), '23h')
  assert.equal(formatDuration(86400), '1d')
  assert.equal(formatDuration(5 * 86400 + 7), '5d')
  assert.equal(formatDuration(Number.NaN), '1m')
})

test('wait text: "waiting 4h", "waiting 5d · stale" past 48 h', () => {
  assert.equal(waitText(NOW - 4 * 3600, NOW), 'waiting 4h')
  assert.equal(waitText(NOW - 48 * 3600, NOW), 'waiting 2d')
  assert.equal(waitText(NOW - 5 * 86400, NOW), 'waiting 5d · stale')
})

test('formatDayClock (phone job fields): every time carries a day, "Today" on the same day', () => {
  assert.equal(formatDayClock(utc(2026, 12, 3, 13, 1), NOW, TZ), 'Today 7:01 AM')
  assert.equal(formatDayClock(utc(2026, 12, 4, 13, 0), NOW, TZ), 'Fri 7:00 AM')
  assert.equal(formatDayClock(utc(2026, 12, 23, 11, 57), NOW, TZ), 'Dec 23 5:57 AM')
  // Only the same-day tier differs from formatClock.
  assert.equal(formatClock(utc(2026, 12, 3, 13, 1), NOW, TZ), '7:01 AM')
  assert.equal(formatDayClock(utc(2026, 12, 2, 17), NOW, TZ), formatClock(utc(2026, 12, 2, 17), NOW, TZ))
  // "Today" is the local calendar day in the page's zone, not the UTC day.
  assert.equal(formatDayClock(utc(2026, 12, 4, 5, 30), NOW, TZ), 'Today 11:30 PM')
  assert.equal(formatDayClock(utc(2026, 12, 4, 6, 30), NOW, TZ), 'Fri 12:30 AM')
})
