// The page's one clock format and one duration format (mission-control-page "Single time format").
// Clock: 12-hour, AM/PM, no leading zero, built from Intl parts so no locale can sneak a 24-hour clock in.
//   - same calendar day as `now` in `tz`:   "7:02 AM"
//   - another day within 6 days either way: "Sun 6:00 PM"
//   - further away:                          "Nov 28 6:00 PM" (a bare weekday would be ambiguous past a week)
// Duration: compact; under 1 h in whole minutes with a floor of "1m" (0 s and clock skew read "1m"), under 24 h
// in whole hours, otherwise whole days. Units come from the bundle.
import { DAY, HOUR, isStale, MINUTE } from './failure.ts'
import type { Translate } from './translate.ts'
import { enT } from './translate.ts'

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(tz: string | undefined, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const id = `${tz ?? ''}|${JSON.stringify(opts)}`
  let f = formatters.get(id)
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: tz })
    } catch {
      // Unknown IANA zone: fall back to the runtime's zone rather than throwing during render.
      f = new Intl.DateTimeFormat('en-US', opts)
    }
    formatters.set(id, f)
  }
  return f
}

function parts(epochSec: number, tz: string | undefined, opts: Intl.DateTimeFormatOptions): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of formatter(tz, opts).formatToParts(new Date(epochSec * 1000))) out[p.type] = p.value
  return out
}

/** The calendar day of an instant in `tz`, as a day number (days since 1970-01-01 of that local date). */
export function localDay(epochSec: number, tz?: string): number {
  const p = parts(epochSec, tz, { year: 'numeric', month: 'numeric', day: 'numeric' })
  return Math.floor(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) / 86_400_000)
}

/** "7:02 AM" (12-hour, no leading zero, always AM/PM). */
export function formatTime(epochSec: number, tz?: string): string {
  const p = parts(epochSec, tz, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' })
  const hour = String(Number(p.hour) % 12 === 0 ? 12 : Number(p.hour) % 12)
  const period = (p.dayPeriod ?? '').toUpperCase() === 'PM' ? 'PM' : 'AM'
  return `${hour}:${p.minute ?? '00'} ${period}`
}

/** A clock time relative to `now` (see header): "7:02 AM", "Sun 6:00 PM" or "Nov 28 6:00 PM". */
export function formatClock(epochSec: number, now: number, tz?: string): string {
  const time = formatTime(epochSec, tz)
  const diff = localDay(epochSec, tz) - localDay(now, tz)
  if (diff === 0) return time
  if (Math.abs(diff) <= 6) return `${parts(epochSec, tz, { weekday: 'short' }).weekday ?? ''} ${time}`
  const d = parts(epochSec, tz, { month: 'short', day: 'numeric' })
  return `${d.month ?? ''} ${d.day ?? ''} ${time}`
}

/** A run in the viewer's rail: always weekday + date + time, so two runs on one day never look alike ("Fri Dec 4, 7:01 AM"). */
export function formatRunDate(epochSec: number, tz?: string): string {
  const d = parts(epochSec, tz, { weekday: 'short', month: 'short', day: 'numeric' })
  return `${d.weekday ?? ''} ${d.month ?? ''} ${d.day ?? ''}, ${formatTime(epochSec, tz)}`
}

/** The viewer header's exact time ("Fri, Dec 4 · 7:01 AM"). */
export function formatLongDate(epochSec: number, tz?: string): string {
  const d = parts(epochSec, tz, { weekday: 'short', month: 'short', day: 'numeric' })
  return `${d.weekday ?? ''}, ${d.month ?? ''} ${d.day ?? ''} · ${formatTime(epochSec, tz)}`
}

/** The phone job fields' clock (LAST / NEXT): formatClock with a day prefix on every tier, so all times share one
 * "<day> <time>" shape: "Today 7:01 AM", "Fri 7:00 AM", "Dec 23 5:57 AM". The weekday and date tiers are exactly
 * formatClock's; only the same-day tier gains "Today" (from the bundle). */
export function formatDayClock(epochSec: number, now: number, tz?: string, t: Translate = enT): string {
  const clock = formatClock(epochSec, now, tz)
  return localDay(epochSec, tz) === localDay(now, tz) ? `${t('time.today')} ${clock}` : clock
}

/** "12m", "4h", "5d" (see header for the rounding). */
export function formatDuration(seconds: number, t: Translate = enT): string {
  const s = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  if (s < HOUR) return t('duration.minutes', Math.max(1, Math.floor(s / MINUTE)))
  if (s < DAY) return t('duration.hours', Math.floor(s / HOUR))
  return t('duration.days', Math.floor(s / DAY))
}

/** "waiting 5d", plus " · stale" past 48 hours. */
export function waitText(since: number, now: number, t: Translate = enT): string {
  const base = t('wait.waiting', formatDuration(now - since, t))
  return isStale(since, now) ? `${base} · ${t('wait.stale')}` : base
}

/**
 * A span in two units for relative text: "6m", "1h 6m", "3h", "2d 4h". Under 1 minute reads "1m" (like formatDuration);
 * minutes drop out at 24 h and over, and a zero lower unit is omitted.
 */
export function formatSpan(seconds: number, t: Translate = enT): string {
  const s = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  if (s < HOUR) return t('duration.minutes', Math.max(1, Math.floor(s / MINUTE)))
  if (s < DAY) {
    const h = Math.floor(s / HOUR)
    const m = Math.floor((s % HOUR) / MINUTE)
    return m === 0 ? t('duration.hours', h) : `${t('duration.hours', h)} ${t('duration.minutes', m)}`
  }
  const d = Math.floor(s / DAY)
  const h = Math.floor((s % DAY) / HOUR)
  return h === 0 ? t('duration.days', d) : `${t('duration.days', d)} ${t('duration.hours', h)}`
}

/** A future time as relative text ("in 1h 6m"); null when the time is not ahead of `now` (callers show the clock). */
export function formatRelativeNext(epochSec: number, now: number, t: Translate = enT): string | null {
  return epochSec <= now ? null : t('inFlight.nextIn', formatSpan(epochSec - now, t))
}
