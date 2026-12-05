// The failure rule (design D6, decision M3), stale marking, and Needs-you ordering. One place, pure.
import type { CronJob } from './types.ts'

export const MINUTE = 60
export const HOUR = 3600
export const DAY = 86400
/** An item waiting longer than this (strictly) is stale. */
export const STALE_AFTER_SECONDS = 48 * HOUR

/**
 * Statuses that count as a failed run: `error` and `delivery_failed`. Not failures: `ok`, `cancelled` (a user or
 * shutdown stop), `blocked_config` (the job could not start because of its configuration; shown via job state, not
 * as a failed run), `delivery_queued` (settles later to ok or delivery_failed), and `null` (never ran).
 */
export const FAILING_STATUSES: readonly string[] = ['error', 'delivery_failed']

export function isFailingStatus(status: string | null): boolean {
  return status !== null && FAILING_STATUSES.includes(status)
}

/**
 * The effective failure streak: `failure_streak`, raised to 1 when the last status is a failure with a streak of 0
 * (a delivery failure leaves the streak untouched; the same floor applies to `error`, so a failed last run is never
 * classified as healthy). 0 whenever the last status is not a failure, so a successful run clears the note even if
 * the stored streak were stale.
 */
export function failureStreak(job: Pick<CronJob, 'failure_streak' | 'last_status'>): number {
  if (!isFailingStatus(job.last_status)) return 0
  return Math.max(1, Math.floor(job.failure_streak))
}

/** The run interval in seconds; `null` (once or unknown schedules) counts as 24 h or longer. */
export function runInterval(job: Pick<CronJob, 'interval_seconds'>): number {
  return job.interval_seconds ?? Number.POSITIVE_INFINITY
}

export type FailureClass = 'none' | 'quiet' | 'needs-you'

/**
 * - `none`: the last run did not fail.
 * - `needs-you`: streak >= 2, or streak >= 1 and the run interval is >= 24 h (or unknown / once).
 * - `quiet`: any other failure; a quiet note on the owning bot's In-flight row.
 */
export function classifyFailure(
  job: Pick<CronJob, 'failure_streak' | 'last_status' | 'interval_seconds'>
): FailureClass {
  const streak = failureStreak(job)
  if (streak === 0) return 'none'
  if (streak >= 2 || runInterval(job) >= DAY) return 'needs-you'
  return 'quiet'
}

/** A Needs-you wait turns amber after 24 hours (the age tint). The word "stale" and the list order still use 48 h. */
export const AGE_TINT_AFTER_SECONDS = 24 * HOUR

/** True when an item has waited longer than 24 h: its wait is drawn amber (never red; red means failure only). */
export function isAged(since: number, now: number): boolean {
  return now - since > AGE_TINT_AFTER_SECONDS
}

export function isStale(since: number, now: number): boolean {
  return now - since > STALE_AFTER_SECONDS
}

export type NeedsYouKind = 'decision' | 'approval' | 'clarify' | 'review' | 'failed'

/**
 * Type order of Needs you: decisions first (cards blocked on Mason), then approvals and clarify prompts (a live
 * session is paused on them), then reviews, then failed jobs (the scheduler keeps running them).
 */
export const KIND_ORDER: readonly NeedsYouKind[] = ['decision', 'approval', 'clarify', 'review', 'failed']

export interface Sortable {
  kind: NeedsYouKind
  since: number
  key: string
}

/** Within a type: stale first, then oldest first, then by key (deterministic). Returns a new array. */
export function sortNeedsYou<T extends Sortable>(items: readonly T[], now: number): T[] {
  return [...items].sort((a, b) => {
    const k = KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
    if (k !== 0) return k
    const s = Number(isStale(b.since, now)) - Number(isStale(a.since, now))
    if (s !== 0) return s
    if (a.since !== b.since) return a.since - b.since
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  })
}
