// Snooze times (needs-you-queue "Snooze"), in the viewer's local time zone:
// - Later today: now + 3 hours, capped at 11:59 PM today (when it is already past 11:59 PM, now + 3 hours).
// - Tomorrow: 9:00 AM tomorrow.
// - Next week: 9:00 AM on the next Monday (a week from today when today is Monday).
// Wall-clock times are converted with Intl, so DST days resolve to the real 9:00 AM.

export type SnoozeChoice = 'later-today' | 'tomorrow' | 'next-week'

export const SNOOZE_CHOICES: readonly SnoozeChoice[] = ['later-today', 'tomorrow', 'next-week']

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface Wall {
  y: number
  m: number
  d: number
  h: number
  min: number
  s: number
  weekday: number
}

function formatterFor(tz: string | undefined): Intl.DateTimeFormat {
  const opts: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    weekday: 'short',
    hourCycle: 'h23'
  }
  try {
    return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: tz })
  } catch {
    return new Intl.DateTimeFormat('en-US', opts)
  }
}

export function wallClock(epochSec: number, tz?: string): Wall {
  const p: Record<string, string> = {}
  for (const part of formatterFor(tz).formatToParts(new Date(epochSec * 1000))) p[part.type] = part.value
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    h: Number(p.hour) % 24,
    min: Number(p.minute),
    s: Number(p.second),
    weekday: Math.max(0, WEEKDAYS.indexOf(p.weekday ?? 'Sun'))
  }
}

/** Epoch seconds of a local wall-clock time in `tz` (day overflow such as d = 32 rolls into the next month). */
export function zonedEpoch(y: number, m: number, d: number, h: number, min: number, tz?: string): number {
  const target = Date.UTC(y, m - 1, d, h, min) / 1000
  let guess = target
  for (let i = 0; i < 3; i++) {
    const w = wallClock(guess, tz)
    const seen = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s) / 1000
    const diff = target - seen
    if (diff === 0) break
    guess += diff
  }
  return guess
}

/** When a snooze chosen at `now` (epoch seconds) ends. */
export function snoozeUntil(choice: SnoozeChoice, now: number, tz?: string): number {
  const w = wallClock(now, tz)
  if (choice === 'later-today') {
    const cap = zonedEpoch(w.y, w.m, w.d, 23, 59, tz)
    const later = now + 3 * 3600
    return cap > now ? Math.min(later, cap) : later
  }
  if (choice === 'tomorrow') return zonedEpoch(w.y, w.m, w.d + 1, 9, 0, tz)
  const ahead = (8 - w.weekday) % 7 || 7
  return zonedEpoch(w.y, w.m, w.d + ahead, 9, 0, tz)
}
