// The template headline and the since-last-visit line (mission-control-page "Template headline",
// "Since-last-visit line"). Counts and names only; never a model call.
//
// Resolved details (documented for design.md):
// - Busy: "<n> things need you." + the waiting-on clause + "Everything else is moving." The clause names the bot
//   that owns the most visible items when it owns 2 or more and no other bot ties it, or, for a single item, its
//   bot ("Librarian is waiting on it."). Unassigned cards never name a bot. "Everything else is moving." is left
//   out while a quiet failure exists, because then something else is not moving.
// - Healthy: "Nothing needs you. N cards finished since 7:02 AM." The second sentence is left out when there is no
//   last visit or no card finished since then (nothing is invented).
// - Broken but not on Mason: one quiet failure names the job as "<profile> <job name>" with "once" / "twice" /
//   "<n> times" (round-2 wording "has failed twice"); several give "Nothing needs you, but 3 jobs have failed."
// - Offline source: any gap (board, a profile's job state, a profile's gateway, saved state) replaces the opening with
//   "Can't reach <sources>; <n> things need you." or, at zero, "Can't reach <sources>, so this may not be
//   everything." It never says "Nothing needs you" while a source is down.
import type { NeedsYouItem, QuietNote } from './classify.ts'
import type { InboxItem } from './gateway-types.ts'
import { formatClock } from './time.ts'
import type { Translate } from './translate.ts'
import { enT } from './translate.ts'
import type { RecentDone } from './types.ts'

/** A data source the page could not read. An unreadable saved-state file is one too: its snoozes decide which
 * items count as waiting. */
export type SourceGap =
  | { kind: 'board' }
  | { kind: 'jobs'; profile: string }
  | { kind: 'gateway'; profile: string }
  | { kind: 'state' }

/** "librarian" -> "Librarian". */
export function botDisplayName(bot: string): string {
  return bot === '' ? bot : bot.charAt(0).toUpperCase() + bot.slice(1)
}

export function sourceName(gap: SourceGap, t: Translate = enT): string {
  if (gap.kind === 'board') return t('sources.board')
  if (gap.kind === 'jobs') return t('sources.jobState', gap.profile)
  if (gap.kind === 'state') return t('sources.savedState')
  return t('sources.gateway', gap.profile)
}

export interface HeadlineInput {
  /** Visible (non-snoozed) Needs-you items. */
  items: readonly Pick<NeedsYouItem, 'bot'>[]
  quietNotes: readonly Pick<QuietNote, 'profile' | 'job' | 'streak'>[]
  gaps: readonly SourceGap[]
  lastVisitAt: number | null
  /** Cards finished since the last visit (from sinceLastVisit); null when unknown. */
  cardsDoneSince: number | null
  now: number
  tz?: string
}

/** The waiting-on clause, or null when no single bot qualifies (see header). */
export function waitingOnClause(items: readonly Pick<NeedsYouItem, 'bot'>[], t: Translate = enT): string | null {
  const counts = new Map<string, number>()
  for (const i of items) if (i.bot !== null) counts.set(i.bot, (counts.get(i.bot) ?? 0) + 1)
  let top: string | null = null
  let max = 0
  let tie = false
  for (const [bot, n] of [...counts].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (n > max) {
      top = bot
      max = n
      tie = false
    } else if (n === max) tie = true
  }
  if (top === null || tie) return null
  if (max >= 2 || (items.length === 1 && max === 1)) return t('headline.waitingOn', botDisplayName(top), max)
  return null
}

export function headline(input: HeadlineInput, t: Translate = enT): string {
  const n = input.items.length
  const clause = n > 0 ? waitingOnClause(input.items, t) : null
  const join = (...s: (string | null)[]) => s.filter((x): x is string => x !== null && x !== '').join(' ')

  if (input.gaps.length > 0) {
    const names = [...new Set(input.gaps.map(g => sourceName(g, t)))]
    return join(t('headline.offline', t('list', names), n), clause)
  }
  if (n > 0) return join(t('headline.count', n), clause, input.quietNotes.length === 0 ? t('headline.moving') : null)

  const [first] = input.quietNotes
  if (first !== undefined) {
    if (input.quietNotes.length === 1)
      return t('headline.brokenOne', `${first.profile} ${first.job.name}`, first.streak)
    return t('headline.brokenMany', input.quietNotes.length)
  }
  const done = input.cardsDoneSince ?? 0
  if (input.lastVisitAt === null || done === 0) return t('headline.nothing')
  return join(
    t('headline.nothing'),
    t('headline.finishedSince', done, formatClock(input.lastVisitAt, input.now, input.tz))
  )
}

export interface SinceLastVisit {
  at: number
  /** Needs-you items (any type) whose wait started after the last visit. */
  newDecisions: number
  /** Visible reports delivered after the last visit. */
  newReports: number
  /** Cards completed after the last visit (recent_done covers 7 days, so an older visit undercounts). */
  cardsDone: number
}

export function sinceLastVisit(input: {
  lastVisitAt: number | null
  items: readonly Pick<NeedsYouItem, 'since'>[]
  reports: readonly Pick<InboxItem, 'delivered_at'>[]
  recentDone: readonly Pick<RecentDone, 'completed_at'>[]
}): SinceLastVisit | null {
  const at = input.lastVisitAt
  if (at === null) return null
  return {
    at,
    newDecisions: input.items.filter(i => i.since > at).length,
    newReports: input.reports.filter(r => r.delivered_at > at).length,
    cardsDone: input.recentDone.filter(d => d.completed_at > at).length
  }
}

/** "Since you were here at 7:02 AM · 1 new decision · 2 new reports · 3 cards done"; null when no last visit. */
export function sinceLine(s: SinceLastVisit | null, now: number, tz?: string, t: Translate = enT): string | null {
  if (s === null) return null
  const parts = [t('since.at', formatClock(s.at, now, tz))]
  if (s.newDecisions > 0) parts.push(t('since.newDecisions', s.newDecisions))
  if (s.newReports > 0) parts.push(t('since.newReports', s.newReports))
  if (s.cardsDone > 0) parts.push(t('since.cardsDone', s.cardsDone))
  return parts.join(' · ')
}
