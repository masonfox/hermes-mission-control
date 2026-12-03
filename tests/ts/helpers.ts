// Shared test factories and a seeded PRNG (no dependencies). Not a test file itself.
import { readFileSync } from 'node:fs'
import type { InboxItem, WaitingSession } from '../../src/core/gateway-types.ts'
import type { CronJob, CronProfile, NeedsYouCard } from '../../src/core/types.ts'

/** Thursday 2026-12-03 12:00 PM in America/Chicago (18:00 UTC). */
export const NOW = Date.UTC(2026, 11, 3, 18, 0) / 1000
export const TZ = 'America/Chicago'
/** 7:02 AM Chicago on the same day. */
export const SEVEN_OH_TWO = Date.UTC(2026, 11, 3, 13, 2) / 1000

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function card(over: Partial<NeedsYouCard> = {}): NeedsYouCard {
  return {
    id: 't_00000001',
    title: 'A card',
    assignee: 'librarian',
    status: 'blocked',
    block_kind: 'needs_input',
    event_id: 1,
    since: NOW - 3600,
    reason: 'Something to decide.',
    review_summary_full: null,
    session_id: null,
    open_parents: 0,
    ...over
  }
}

export function job(over: Partial<CronJob> = {}): CronJob {
  return {
    id: 'job000000001',
    name: 'infra scout',
    enabled: true,
    paused: false,
    schedule: { kind: 'interval', minutes: 240, expr: null, run_at: null, display: 'every 240m' },
    interval_seconds: 14400,
    last_run_at: NOW - 3600,
    next_run_at: NOW + 3 * 3600,
    created_at: NOW - 30 * 86400,
    last_status: 'ok',
    last_error: null,
    last_delivery_error: null,
    failure_streak: 0,
    delivers_to_inbox: true,
    ...over
  }
}

export function cronProfile(profile: string, jobs: CronJob[]): CronProfile {
  return { profile, state: 'ok', error: null, jobs }
}

export function report(over: Partial<InboxItem> = {}): InboxItem {
  return {
    profile: 'default',
    session_id: 's_report_1',
    job_id: 'job000000001',
    job_name: 'infra scout',
    delivered_at: NOW - 1800,
    preview: 'All good.',
    unread: true,
    running: false,
    ...over
  }
}

export function waiting(over: Partial<WaitingSession> = {}): WaitingSession {
  return {
    profile: 'ops',
    session: {
      id: 's_live_1',
      title: 'Deploy check',
      source: 'desktop',
      status: 'waiting',
      last_active: NOW - 600,
      started_at: NOW - 1200
    },
    approvals: [],
    clarify: null,
    ...over
  }
}

/** mulberry32: a small deterministic PRNG. */
export function prng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pick<T>(rand: () => number, xs: readonly T[]): T {
  const v = xs[Math.floor(rand() * xs.length)]
  if (v === undefined) throw new Error('pick from empty list')
  return v
}
