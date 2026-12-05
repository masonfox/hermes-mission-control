// In-flight lines (in-flight-rollup): the board totals line, one status line per bot, the cron health line and the
// quiet failure note. Card references keep "Card title (t_id)" as separate parts so the id can be styled dimmer.
//
// Resolved details (documented for design.md):
// - Totals: "<n> waiting on you · <n> waiting on cards/time" always; then todo, scheduled and done only when > 0;
//   then "<n> snoozed" only when > 0. Waiting on you = card items (decision + review) in the visible Needs-you list;
//   snoozed = card items hidden by a snooze. There is no "blocked" and no "unclassified" figure.
// - Bot line: "<n> running · <first running card>", else "<n> ready · <first ready card>", else "<n> scheduled",
//   else "Idle"; then "<n> waiting on you" (all of the bot's visible Needs-you items) when > 0.
// - Cron line: "3 jobs · last checked <latest last_run_at> · next <earliest next_run_at of enabled, unpaused jobs>";
//   missing parts are dropped. Unreadable or absent job state: "job state unavailable"; no jobs.json or no jobs:
//   "no scheduled jobs".
import type { NeedsYouItem, QuietNote } from './classify.ts'
import { cardItemCount } from './classify.ts'
import { formatClock, formatRelativeNext } from './time.ts'
import type { Translate } from './translate.ts'
import { enT } from './translate.ts'
import type { BoardCounts, BotBoard, CronProfile } from './types.ts'

/** The order bot rows appear in; other profiles follow alphabetically. */
export const BOT_ORDER: readonly string[] = ['default', 'ops', 'dev', 'librarian']

export function orderBots(names: Iterable<string>): string[] {
  const set = new Set(names)
  const known = BOT_ORDER.filter(b => set.has(b))
  const rest = [...set].filter(b => !BOT_ORDER.includes(b)).sort()
  return [...known, ...rest]
}

export interface CardName {
  title: string
  id: string
}

export function cardName(title: string, id: string): CardName {
  return { title: title.trim(), id }
}

/** "Card title (t_id)": the plain-text form, used for search and accessible names. */
export function cardNameText(c: CardName): string {
  return c.title === '' ? `(${c.id})` : `${c.title} (${c.id})`
}

export type LinePart =
  | { kind: 'text'; text: string }
  | { kind: 'card'; card: CardName }
  | { kind: 'waiting'; text: string; count: number }

export function lineText(parts: readonly LinePart[]): string {
  return parts.map(p => (p.kind === 'card' ? cardNameText(p.card) : p.text)).join(' · ')
}

/** One figure of the totals line: the desktop line joins their texts with " · "; the phone shows one chip each.
 * `accent`: "waiting on you", shown in the accent color. */
export interface TotalsPart {
  key: 'waitingOnYou' | 'waitingCardsTime' | 'todo' | 'scheduled' | 'done' | 'snoozed'
  text: string
  accent: boolean
}

/** The figures of the totals line, in order (see header). */
export function totalsParts(
  input: { totals: BoardCounts; needsYou: readonly NeedsYouItem[]; snoozed: readonly NeedsYouItem[] },
  t: Translate = enT
): TotalsPart[] {
  const { totals } = input
  const part = (key: TotalsPart['key'], n: number): TotalsPart => ({
    key,
    text: t(`totals.${key}`, n),
    accent: key === 'waitingOnYou'
  })
  const parts = [part('waitingOnYou', cardItemCount(input.needsYou))]
  parts.push(part('waitingCardsTime', totals.waiting_cards_time))
  if (totals.todo > 0) parts.push(part('todo', totals.todo))
  if (totals.scheduled > 0) parts.push(part('scheduled', totals.scheduled))
  if (totals.done > 0) parts.push(part('done', totals.done))
  const snoozed = cardItemCount(input.snoozed)
  if (snoozed > 0) parts.push(part('snoozed', snoozed))
  return parts
}

/** "0 waiting on you · 6 waiting on cards/time · 4 todo · 2 scheduled · 101 done" (see header). */
export function totalsLine(
  input: { totals: BoardCounts; needsYou: readonly NeedsYouItem[]; snoozed: readonly NeedsYouItem[] },
  t: Translate = enT
): string {
  return totalsParts(input, t)
    .map(p => p.text)
    .join(' · ')
}

/** Visible Needs-you items per bot (the "<n> waiting on you" link). */
export function waitingByBot(items: readonly Pick<NeedsYouItem, 'bot'>[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const i of items) if (i.bot !== null) m.set(i.bot, (m.get(i.bot) ?? 0) + 1)
  return m
}

/** `labeled` (phone): the kanban scheduled figure reads "<n> scheduled cards", so it cannot be mistaken for the
 * cron job count; every other part is identical. */
export function botStatusParts(
  input: {
    board: BotBoard | undefined
    waitingOnYou: number
    needsYouCardIds?: ReadonlySet<string>
    labeled?: boolean
  },
  t: Translate = enT
): LinePart[] {
  const b = input.board
  const skip = input.needsYouCardIds ?? new Set<string>()
  const active = (b?.active ?? []).filter(c => !skip.has(c.id))
  const parts: LinePart[] = []
  const first = (status: 'running' | 'ready') => active.find(c => c.status === status)
  if (b !== undefined && b.running > 0) {
    parts.push({ kind: 'text', text: t('inFlight.running', b.running) })
    const c = first('running')
    if (c !== undefined) parts.push({ kind: 'card', card: cardName(c.title, c.id) })
  } else if (b !== undefined && b.ready > 0) {
    parts.push({ kind: 'text', text: t('inFlight.ready', b.ready) })
    const c = first('ready')
    if (c !== undefined) parts.push({ kind: 'card', card: cardName(c.title, c.id) })
  } else if (b !== undefined && b.scheduled > 0) {
    parts.push({
      kind: 'text',
      text: input.labeled === true ? t('inFlight.scheduledCards', b.scheduled) : t('inFlight.scheduled', b.scheduled)
    })
  } else {
    parts.push({ kind: 'text', text: t('inFlight.idle') })
  }
  if (input.waitingOnYou > 0) {
    parts.push({ kind: 'waiting', text: t('inFlight.waitingOnYou', input.waitingOnYou), count: input.waitingOnYou })
  }
  return parts
}

/** "1 running · Card title (t_id)", "Idle", "Idle · 3 waiting on you" (see header). */
export function botStatusLine(
  input: { board: BotBoard | undefined; waitingOnYou: number; needsYouCardIds?: ReadonlySet<string> },
  t: Translate = enT
): string {
  return lineText(botStatusParts(input, t))
}

/** "3 jobs · last checked 11:55 AM · next 3:55 PM" (see header). */
export function cronLine(profile: CronProfile | undefined, now: number, tz?: string, t: Translate = enT): string {
  if (profile === undefined || profile.state === 'unreadable') return t('gaps.jobStateUnavailable')
  if (profile.state === 'no_jobs' || profile.jobs.length === 0) return t('gaps.noScheduledJobs')
  const parts = [t('inFlight.jobs', profile.jobs.length)]
  const last = Math.max(...profile.jobs.map(j => j.last_run_at ?? Number.NEGATIVE_INFINITY))
  if (Number.isFinite(last)) parts.push(t('inFlight.lastChecked', formatClock(last, now, tz)))
  const next = Math.min(
    ...profile.jobs.filter(j => j.enabled && !j.paused).map(j => j.next_run_at ?? Number.POSITIVE_INFINITY)
  )
  if (Number.isFinite(next))
    parts.push(t('inFlight.next', formatRelativeNext(next, now, t) ?? formatClock(next, now, tz)))
  return parts.join(' · ')
}

/** The absolute clock of the cron line's next run (its tooltip: the line itself reads relative); null when none. */
export function cronNextClock(
  profile: CronProfile | undefined,
  now: number,
  tz?: string,
  _t: Translate = enT
): string | null {
  if (profile === undefined || profile.state === 'unreadable' || profile.jobs.length === 0) return null
  const next = Math.min(
    ...profile.jobs.filter(j => j.enabled && !j.paused).map(j => j.next_run_at ?? Number.POSITIVE_INFINITY)
  )
  return Number.isFinite(next) ? formatClock(next, now, tz) : null
}

/** "infra scout failed 11:00 AM · next run 3:00 PM"; parts with no time are dropped. */
export function quietNoteLine(
  note: Pick<QuietNote, 'job' | 'failedAt' | 'nextRunAt'>,
  now: number,
  tz?: string,
  t: Translate = enT
): string {
  const parts = [
    note.failedAt === null ? note.job.name : t('inFlight.failedAt', note.job.name, formatClock(note.failedAt, now, tz))
  ]
  if (note.nextRunAt !== null) parts.push(t('inFlight.nextRun', formatClock(note.nextRunAt, now, tz)))
  return parts.join(' · ')
}

/** "unavailable · last good data 11:55 AM" for a profile whose gateway cannot be reached. */
export function unavailableLine(lastGood: number | null, now: number, tz?: string, t: Translate = enT): string {
  const parts = [t('gaps.unavailable')]
  if (lastGood !== null) parts.push(t('gaps.lastGood', formatClock(lastGood, now, tz)))
  return parts.join(' · ')
}
