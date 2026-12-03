// Backend payload types (docs/contract.md, v1). Every timestamp is epoch SECONDS. Pure types, no runtime code
// besides the empty-value constants, so node:test and the bundle share them.

/** Count buckets used per bot and for the whole board (contract "GET /summary"). */
export interface BoardCounts {
  running: number
  ready: number
  todo: number
  triage: number
  scheduled: number
  review: number
  /** Blocked with kind needs_input | capability | NULL. */
  blocked_person: number
  /** Blocked with kind dependency | transient, plus todo cards with an open parent. */
  waiting_cards_time: number
  done: number
}

export const COUNT_KEYS: readonly (keyof BoardCounts)[] = [
  'running',
  'ready',
  'todo',
  'triage',
  'scheduled',
  'review',
  'blocked_person',
  'waiting_cards_time',
  'done'
]

export const ZERO_COUNTS: Readonly<BoardCounts> = Object.freeze({
  running: 0,
  ready: 0,
  todo: 0,
  triage: 0,
  scheduled: 0,
  review: 0,
  blocked_person: 0,
  waiting_cards_time: 0,
  done: 0
})

/**
 * A card the backend sends for Needs you. The backend sends only blocked (needs_input/capability/NULL) and review
 * cards; the page re-applies the inclusion rule, so `status` and `block_kind` are kept as open strings here.
 */
export interface NeedsYouCard {
  id: string
  title: string
  assignee: string | null
  /** "blocked" | "review" per the contract; anything else is excluded by the classifier. */
  status: string
  /** "needs_input" | "capability" | null per the contract (dependency/transient are excluded if they ever arrive). */
  block_kind: string | null
  event_id: number | null
  since: number
  reason: string | null
  review_summary_full: string | null
  session_id: string | null
  /** Parent cards not done (contract v1, additive): >0 means a resume returns the card to todo. 0 when absent. */
  open_parents: number
}

export interface ActiveCard {
  id: string
  title: string
  status: 'running' | 'ready'
  latest: string | null
  since: number
}

export interface BotBoard extends BoardCounts {
  active: ActiveCard[]
}

export interface RecentDone {
  id: string
  title: string
  assignee: string | null
  completed_at: number
}

export interface KanbanSummary {
  ok: boolean
  error: string | null
  open_mode: string | null
  cards: NeedsYouCard[]
  bots: Record<string, BotBoard>
  totals: BoardCounts
  recent_done: RecentDone[]
}

export interface CronSchedule {
  kind: string
  minutes: number | null
  expr: string | null
  run_at: number | string | null
  display: string | null
}

export interface CronJob {
  id: string
  name: string
  enabled: boolean
  paused: boolean
  schedule: CronSchedule
  /** Computed by the backend; null for once / unknown schedules (treated as >= 24 h by the failure rule). */
  interval_seconds: number | null
  last_run_at: number | null
  next_run_at: number | null
  created_at: number | null
  /** ok | error | delivery_failed | cancelled | blocked_config | delivery_queued | null */
  last_status: string | null
  last_error: string | null
  last_delivery_error: string | null
  failure_streak: number
  delivers_to_inbox: boolean
}

export type CronProfileState = 'ok' | 'no_jobs' | 'unreadable'

export interface CronProfile {
  profile: string
  state: CronProfileState
  error: string | null
  jobs: CronJob[]
}

export interface Summary {
  version: number
  generated_at: number
  kanban: KanbanSummary
  cron: CronProfile[]
  profiles: string[]
}

export interface Snooze {
  key: string
  until: number
}

export interface StateFile {
  version: number
  snoozes: Snooze[]
  archived: string[]
  last_visit_at: number | null
}

export interface StateResponse {
  ok: boolean
  label: string | null
  state: StateFile
}

export const EMPTY_STATE: Readonly<StateFile> = Object.freeze({
  version: 1,
  snoozes: [],
  archived: [],
  last_visit_at: null
})

/** Result of a guard over a list or payload: the valid value plus how many items were dropped as invalid. */
export interface Guarded<T> {
  value: T
  dropped: number
  /** Set when the envelope itself was malformed (e.g. a list field missing or not an array): `value` is then an
   * empty stand-in, not a confirmed empty list. */
  invalid?: true
}
