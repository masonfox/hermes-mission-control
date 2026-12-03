// The inclusion classifier (needs-you-queue "Inclusion rule", design D6): turns the backend summary, the gateway
// reads and the saved state into the page's homes. Every event lands in exactly one home:
//   needsYou | snoozed | inFlightNotes | reports | archivedReports
// and an Inbox item for a failed run lands in none of the report homes (its home is the job's failure).
import type { AskBlock, ReviewRecommendation } from './ask-block.ts'
import { parseAskBlock, parseReviewSummary } from './ask-block.ts'
import type { FailureClass, NeedsYouKind } from './failure.ts'
import { classifyFailure, failureStreak, isFailingStatus, isStale, sortNeedsYou } from './failure.ts'
import type { ClarifyRequestEvent, GatewayRoute, InboxItem, PendingApproval, WaitingSession } from './gateway-types.ts'
import type { CronJob, CronProfile, NeedsYouCard, Snooze } from './types.ts'

/** Block kinds that wait on a person. `null` (untyped / legacy) waits on a person too. */
export const PERSON_BLOCK_KINDS: readonly string[] = ['needs_input', 'capability']

/**
 * A failed run's Inbox item is matched to the job's failure when its delivery time is within this many seconds of
 * the job's `last_run_at` (either side: the scheduler stamps `last_run_at` around the run and files the item at the
 * end of the same firing). Older failed runs cannot be told apart from successful ones with the data the page has
 * (jobs.json keeps only the last status), so they stay in Reports.
 */
export const FAILED_RUN_MATCH_SECONDS = 120

export const itemKeys = {
  card: (id: string) => `card:${id}`,
  approval: (profile: string, session: string, request: string) => `approval:${profile}:${session}:${request}`,
  clarify: (profile: string, session: string) => `clarify:${profile}:${session}:waiting`,
  job: (profile: string, job: string) => `job:${profile}:${job}`,
  report: (profile: string, session: string) => `report:${profile}:${session}`
}

/** True when a card belongs in Needs you: blocked on a person (needs_input, capability, untyped) or in review. */
export function isNeedsYouCard(card: Pick<NeedsYouCard, 'status' | 'block_kind'>): boolean {
  if (card.status === 'review') return true
  if (card.status !== 'blocked') return false
  return card.block_kind === null || PERSON_BLOCK_KINDS.includes(card.block_kind)
}

interface ItemBase {
  key: string
  kind: NeedsYouKind
  /** The bot (profile / assignee) the item belongs to; null for an unassigned card. */
  bot: string | null
  /** When the wait started, epoch seconds. */
  since: number
  stale: boolean
}

export interface DecisionItem extends ItemBase {
  kind: 'decision'
  card: NeedsYouCard
  ask: AskBlock
}

export interface ReviewItem extends ItemBase {
  kind: 'review'
  card: NeedsYouCard
  recommendation: ReviewRecommendation | null
  /** The review summary without its RECOMMEND line (full summary when available). */
  summary: string
}

export interface ApprovalItem extends ItemBase {
  kind: 'approval'
  profile: string
  /** The route the session was read through: the approval is answered through the same one. */
  route?: GatewayRoute
  sessionId: string
  sessionTitle: string | null
  approval: PendingApproval
}

/**
 * A session waiting on Mason with no pending approval (a clarify prompt or another open request). The question is
 * known only when a `clarify.request` event was seen for it; the only action is Open thread.
 */
export interface ClarifyItem extends ItemBase {
  kind: 'clarify'
  profile: string
  route?: GatewayRoute
  sessionId: string
  sessionTitle: string | null
  question: string | null
}

export interface FailedItem extends ItemBase {
  kind: 'failed'
  profile: string
  job: CronJob
  streak: number
}

export type NeedsYouItem = DecisionItem | ReviewItem | ApprovalItem | ClarifyItem | FailedItem

/** A failure below the threshold: a quiet note on the owning bot's In-flight row. */
export interface QuietNote {
  key: string
  profile: string
  job: CronJob
  streak: number
  failedAt: number | null
  nextRunAt: number | null
}

export interface ClassifyInput {
  now: number
  cards: readonly NeedsYouCard[]
  cron: readonly CronProfile[]
  waiting: readonly WaitingSession[]
  reports: readonly InboxItem[]
  state: { snoozes: readonly Snooze[]; archived: readonly string[] }
}

export interface Classified {
  /** Visible Needs-you items, sorted (failure.ts `sortNeedsYou`). */
  needsYou: NeedsYouItem[]
  /** Needs-you items hidden by an active snooze, same order. */
  snoozed: NeedsYouItem[]
  inFlightNotes: QuietNote[]
  /** Unread first, newest first; then read, newest first. Archived and failed-run items excluded. */
  reports: InboxItem[]
  archivedReports: InboxItem[]
  /** Inbox items for failed runs, kept out of every report list (their home is the job failure). */
  failedRunReports: InboxItem[]
}

function cardItem(card: NeedsYouCard, now: number): NeedsYouItem {
  const base = { key: itemKeys.card(card.id), bot: card.assignee, since: card.since, stale: isStale(card.since, now) }
  if (card.status === 'review') {
    const r = parseReviewSummary(card.review_summary_full ?? card.reason)
    return { ...base, kind: 'review', card, recommendation: r.recommendation, summary: r.text }
  }
  return { ...base, kind: 'decision', card, ask: parseAskBlock(card.reason) }
}

function waitingItems(w: WaitingSession, now: number): NeedsYouItem[] {
  if (w.session.status !== 'waiting') return []
  const since = w.session.last_active ?? w.session.started_at ?? now
  const common = {
    bot: w.profile,
    since,
    stale: isStale(since, now),
    profile: w.profile,
    ...(w.route === undefined ? {} : { route: w.route }),
    sessionId: w.session.id,
    sessionTitle: w.session.title
  }
  if (w.approvals !== null && w.approvals.length > 0) {
    return w.approvals.map(approval => ({
      ...common,
      kind: 'approval' as const,
      key: itemKeys.approval(w.profile, w.session.id, approval.request_id),
      approval
    }))
  }
  const clarify: ClarifyRequestEvent | null = w.clarify
  // Approvals unknown (the lookup failed): only an observed clarify event justifies a Clarify item; the profile's
  // gateway gap carries the rest.
  if (w.approvals === null && clarify === null) return []
  return [
    {
      ...common,
      kind: 'clarify' as const,
      key: itemKeys.clarify(w.profile, w.session.id),
      question: clarify !== null && clarify.question.trim() !== '' ? clarify.question.trim() : null
    }
  ]
}

function reportOrder(a: InboxItem, b: InboxItem): number {
  if (a.unread !== b.unread) return a.unread ? -1 : 1
  if (a.delivered_at !== b.delivered_at) return b.delivered_at - a.delivered_at
  const ka = itemKeys.report(a.profile, a.session_id)
  const kb = itemKeys.report(b.profile, b.session_id)
  return ka < kb ? -1 : ka > kb ? 1 : 0
}

/** True when an Inbox item is the report of a job's current failed run (see FAILED_RUN_MATCH_SECONDS). */
export function isFailedRunReport(item: InboxItem, jobs: ReadonlyMap<string, CronJob>): boolean {
  const job = jobs.get(`${item.profile}\u0000${item.job_id}`)
  if (job === undefined || !isFailingStatus(job.last_status) || job.last_run_at === null) return false
  return Math.abs(item.delivered_at - job.last_run_at) <= FAILED_RUN_MATCH_SECONDS
}

export function classify(input: ClassifyInput): Classified {
  const { now } = input
  const snoozedKeys = new Set(input.state.snoozes.filter(s => s.until > now).map(s => s.key))
  const archived = new Set(input.state.archived)
  const seen = new Set<string>()
  const items: NeedsYouItem[] = []
  const add = (item: NeedsYouItem) => {
    if (seen.has(item.key)) return
    seen.add(item.key)
    items.push(item)
  }

  for (const card of input.cards) if (isNeedsYouCard(card)) add(cardItem(card, now))
  for (const w of input.waiting) for (const item of waitingItems(w, now)) add(item)

  const inFlightNotes: QuietNote[] = []
  const jobs = new Map<string, CronJob>()
  for (const p of input.cron) {
    for (const job of p.jobs) {
      const key = itemKeys.job(p.profile, job.id)
      if (seen.has(key)) continue
      jobs.set(`${p.profile}\u0000${job.id}`, job)
      const cls: FailureClass = classifyFailure(job)
      if (cls === 'none') continue
      seen.add(key)
      const streak = failureStreak(job)
      if (cls === 'quiet') {
        inFlightNotes.push({
          key,
          profile: p.profile,
          job,
          streak,
          failedAt: job.last_run_at,
          nextRunAt: job.next_run_at
        })
      } else {
        const since = job.last_run_at ?? job.created_at ?? now
        items.push({
          key,
          kind: 'failed',
          bot: p.profile,
          since,
          stale: isStale(since, now),
          profile: p.profile,
          job,
          streak
        })
      }
    }
  }

  const sorted = sortNeedsYou(items, now)
  const reports: InboxItem[] = []
  const archivedReports: InboxItem[] = []
  const failedRunReports: InboxItem[] = []
  const reportSeen = new Set<string>()
  for (const r of input.reports) {
    const key = itemKeys.report(r.profile, r.session_id)
    if (reportSeen.has(key)) continue
    reportSeen.add(key)
    if (isFailedRunReport(r, jobs)) failedRunReports.push(r)
    else if (archived.has(key)) archivedReports.push(r)
    else reports.push(r)
  }

  return {
    needsYou: sorted.filter(i => !snoozedKeys.has(i.key)),
    snoozed: sorted.filter(i => snoozedKeys.has(i.key)),
    inFlightNotes,
    reports: reports.sort(reportOrder),
    archivedReports: archivedReports.sort(reportOrder),
    failedRunReports
  }
}

/** Card items (decision + review) of a list: the "waiting on you" figure of the board totals. */
export function cardItemCount(items: readonly NeedsYouItem[]): number {
  return items.filter(i => i.kind === 'decision' || i.kind === 'review').length
}
