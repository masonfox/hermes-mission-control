// Hand-written type guards for the backend payload (docs/contract.md) and the gateway results
// (docs/research/gateway-contracts.md). Rules: never throw; an invalid list item is dropped and counted; unknown
// extra fields are ignored; nullable fields of the wrong type read as null; a missing required field rejects the item.
import type {
  ClarifyRequestEvent,
  InboxItem,
  PendingApproval,
  SessionActiveItem,
  SessionActiveStatus,
  TranscriptResult,
  TranscriptRow
} from './gateway-types.ts'
import type {
  ActiveCard,
  BoardCounts,
  BotBoard,
  CronJob,
  CronProfile,
  CronProfileState,
  CronSchedule,
  Guarded,
  KanbanSummary,
  NeedsYouCard,
  RecentDone,
  Snooze,
  StateFile,
  StateResponse,
  Summary
} from './types.ts'
import { COUNT_KEYS, EMPTY_STATE, ZERO_COUNTS } from './types.ts'

type Rec = Record<string, unknown>

export function isRecord(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isStr(v: unknown): v is string {
  return typeof v === 'string'
}

function isNonEmptyStr(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function isBool(v: unknown): v is boolean {
  return typeof v === 'boolean'
}

function strOrNull(v: unknown): string | null {
  return isStr(v) ? v : null
}

function numOrNull(v: unknown): number | null {
  return isNum(v) ? v : null
}

/** Applies `item` to every element of `raw`; invalid elements are dropped and counted. A non-array is an empty
 * stand-in marked `invalid` (the caller decides whether that is a gap). */
export function guardList<T>(raw: unknown, item: (v: unknown) => T | null): Guarded<T[]> {
  if (!Array.isArray(raw)) return { value: [], dropped: 0, invalid: true }
  const value: T[] = []
  let dropped = 0
  for (const v of raw) {
    const ok = item(v)
    if (ok === null) dropped++
    else value.push(ok)
  }
  return { value, dropped }
}

// ── Backend /summary ──

export function guardNeedsYouCard(v: unknown): NeedsYouCard | null {
  if (!isRecord(v)) return null
  if (!isNonEmptyStr(v.id) || !isStr(v.title) || !isNonEmptyStr(v.status) || !isNum(v.since)) return null
  return {
    id: v.id,
    title: v.title,
    assignee: strOrNull(v.assignee),
    status: v.status,
    block_kind: strOrNull(v.block_kind),
    event_id: numOrNull(v.event_id),
    since: v.since,
    reason: strOrNull(v.reason),
    review_summary_full: strOrNull(v.review_summary_full),
    session_id: strOrNull(v.session_id),
    // Additive field: an older backend omits it (treated as 0, i.e. a resume predicts ready).
    open_parents: isNum(v.open_parents) && v.open_parents > 0 ? Math.floor(v.open_parents) : 0
  }
}

export function guardActiveCard(v: unknown): ActiveCard | null {
  if (!isRecord(v)) return null
  if (!isNonEmptyStr(v.id) || !isStr(v.title) || !isNum(v.since)) return null
  if (v.status !== 'running' && v.status !== 'ready') return null
  return { id: v.id, title: v.title, status: v.status, latest: strOrNull(v.latest), since: v.since }
}

export function guardCounts(v: unknown): BoardCounts | null {
  if (!isRecord(v)) return null
  const out: BoardCounts = { ...ZERO_COUNTS }
  for (const k of COUNT_KEYS) {
    const n = v[k]
    if (!isNum(n) || n < 0) return null
    out[k] = n
  }
  return out
}

function guardBotBoard(v: unknown): { bot: BotBoard; dropped: number } | null {
  const counts = guardCounts(v)
  if (counts === null || !isRecord(v)) return null
  const active = guardList(v.active, guardActiveCard)
  return { bot: { ...counts, active: active.value }, dropped: active.dropped }
}

export function guardRecentDone(v: unknown): RecentDone | null {
  if (!isRecord(v)) return null
  if (!isNonEmptyStr(v.id) || !isStr(v.title) || !isNum(v.completed_at)) return null
  return { id: v.id, title: v.title, assignee: strOrNull(v.assignee), completed_at: v.completed_at }
}

function emptyKanban(error: string | null): KanbanSummary {
  return {
    ok: false,
    error,
    open_mode: null,
    cards: [],
    bots: {},
    totals: { ...ZERO_COUNTS },
    recent_done: []
  }
}

export function guardKanban(v: unknown): Guarded<KanbanSummary> {
  if (!isRecord(v)) return { value: emptyKanban('invalid kanban payload'), dropped: 0 }
  if (v.ok !== true) return { value: emptyKanban(strOrNull(v.error)), dropped: 0 }
  const totals = guardCounts(v.totals)
  // Totals we cannot read would make every figure a guess: treat the board as a labeled gap instead.
  if (totals === null) return { value: emptyKanban('invalid board totals'), dropped: 1 }
  let dropped = 0
  const cards = guardList(v.cards, guardNeedsYouCard)
  dropped += cards.dropped
  const recent = guardList(v.recent_done, guardRecentDone)
  dropped += recent.dropped
  const bots: Record<string, BotBoard> = {}
  if (isRecord(v.bots)) {
    for (const [name, raw] of Object.entries(v.bots)) {
      const b = guardBotBoard(raw)
      if (b === null) dropped++
      else {
        bots[name] = b.bot
        dropped += b.dropped
      }
    }
  }
  return {
    value: {
      ok: true,
      error: null,
      open_mode: strOrNull(v.open_mode),
      cards: cards.value,
      bots,
      totals,
      recent_done: recent.value
    },
    dropped
  }
}

function guardSchedule(v: unknown): CronSchedule | null {
  if (!isRecord(v) || !isNonEmptyStr(v.kind)) return null
  const runAt = isNum(v.run_at) || isStr(v.run_at) ? v.run_at : null
  return {
    kind: v.kind,
    minutes: numOrNull(v.minutes),
    expr: strOrNull(v.expr),
    run_at: runAt,
    display: strOrNull(v.display)
  }
}

export function guardCronJob(v: unknown): CronJob | null {
  if (!isRecord(v)) return null
  if (!isNonEmptyStr(v.id) || !isStr(v.name) || !isBool(v.enabled) || !isBool(v.paused)) return null
  if (!isNum(v.failure_streak) || v.failure_streak < 0 || !isBool(v.delivers_to_inbox)) return null
  const schedule = guardSchedule(v.schedule)
  if (schedule === null) return null
  return {
    id: v.id,
    name: v.name,
    enabled: v.enabled,
    paused: v.paused,
    schedule,
    interval_seconds: numOrNull(v.interval_seconds),
    last_run_at: numOrNull(v.last_run_at),
    next_run_at: numOrNull(v.next_run_at),
    created_at: numOrNull(v.created_at),
    last_status: strOrNull(v.last_status),
    last_error: strOrNull(v.last_error),
    last_delivery_error: strOrNull(v.last_delivery_error),
    failure_streak: Math.floor(v.failure_streak),
    delivers_to_inbox: v.delivers_to_inbox
  }
}

const PROFILE_STATES: readonly CronProfileState[] = ['ok', 'no_jobs', 'unreadable']

export function guardCronProfile(v: unknown): Guarded<CronProfile> | null {
  if (!isRecord(v) || !isNonEmptyStr(v.profile)) return null
  const state = PROFILE_STATES.find(s => s === v.state)
  if (state === undefined) return null
  const jobs = guardList(v.jobs, guardCronJob)
  return { value: { profile: v.profile, state, error: strOrNull(v.error), jobs: jobs.value }, dropped: jobs.dropped }
}

/** Guards GET /summary. `value` is null only when the payload is not a summary at all. */
export function guardSummary(v: unknown): Guarded<Summary | null> {
  if (!isRecord(v) || !isNum(v.version) || !isNum(v.generated_at)) return { value: null, dropped: 0 }
  const kanban = guardKanban(v.kanban)
  let dropped = kanban.dropped
  const cron: CronProfile[] = []
  if (Array.isArray(v.cron)) {
    for (const raw of v.cron) {
      const p = guardCronProfile(raw)
      if (p === null) dropped++
      else {
        cron.push(p.value)
        dropped += p.dropped
      }
    }
  }
  const profiles = guardList(v.profiles, p => (isNonEmptyStr(p) ? p : null))
  dropped += profiles.dropped
  return {
    value: { version: v.version, generated_at: v.generated_at, kanban: kanban.value, cron, profiles: profiles.value },
    dropped
  }
}

// ── State ──

function guardSnooze(v: unknown): Snooze | null {
  if (!isRecord(v) || !isNonEmptyStr(v.key) || !isNum(v.until)) return null
  return { key: v.key, until: v.until }
}

/** Guards the state object (state.json content). Invalid input reads as the empty state. */
export function guardStateFile(v: unknown): Guarded<StateFile> {
  if (!isRecord(v)) return { value: { ...EMPTY_STATE, snoozes: [], archived: [] }, dropped: 0 }
  const snoozes = guardList(v.snoozes, guardSnooze)
  const archived = guardList(v.archived, a => (isNonEmptyStr(a) ? a : null))
  return {
    value: {
      version: isNum(v.version) ? v.version : 1,
      snoozes: snoozes.value,
      archived: archived.value,
      last_visit_at: numOrNull(v.last_visit_at)
    },
    dropped: snoozes.dropped + archived.dropped
  }
}

/** Guards GET/PUT /state. A response we cannot read is `ok: false` with the empty state (labeled by the page). */
export function guardStateResponse(v: unknown): Guarded<StateResponse> {
  if (!isRecord(v) || !isBool(v.ok) || !isRecord(v.state)) {
    return { value: { ok: false, label: null, state: { ...EMPTY_STATE, snoozes: [], archived: [] } }, dropped: 0 }
  }
  const state = guardStateFile(v.state)
  return { value: { ok: v.ok, label: strOrNull(v.label), state: state.value }, dropped: state.dropped }
}

// ── Gateway ──

/** Guards one `inbox.list` result for `profile` (accepts `{items}` or a bare array). */
export function guardInboxList(v: unknown, profile: string): Guarded<InboxItem[]> {
  const raw = isRecord(v) ? v.items : v
  return guardList(raw, item => {
    if (!isRecord(item)) return null
    if (!isNonEmptyStr(item.session_id) || !isStr(item.job_id) || !isStr(item.job_name)) return null
    if (!isNum(item.delivered_at) || !isBool(item.unread)) return null
    return {
      profile,
      session_id: item.session_id,
      job_id: item.job_id,
      job_name: item.job_name,
      delivered_at: item.delivered_at,
      preview: isStr(item.preview) ? item.preview : '',
      unread: item.unread,
      running: item.running === true
    }
  })
}

const SESSION_STATUSES: readonly SessionActiveStatus[] = ['waiting', 'working', 'starting', 'idle']

/** Malformed rows (not an object, no id, a missing/empty/non-string status) are dropped and counted; a well-formed
 * row with a nonempty status string the page does not handle is skipped without counting (a forward-compatible
 * variant, not a gap). */
export function guardActiveList(v: unknown): Guarded<SessionActiveItem[]> {
  const raw = isRecord(v) ? v.sessions : v
  const g = guardList<SessionActiveItem | 'unsupported'>(raw, s => {
    if (!isRecord(s) || !isNonEmptyStr(s.id) || !isNonEmptyStr(s.status)) return null
    const status = SESSION_STATUSES.find(x => x === s.status)
    if (status === undefined) return 'unsupported'
    const out: SessionActiveItem = {
      id: s.id,
      title: strOrNull(s.title),
      source: isStr(s.source) ? s.source : '',
      status,
      last_active: numOrNull(s.last_active),
      started_at: numOrNull(s.started_at)
    }
    if (isNum(s.message_count)) out.message_count = s.message_count
    if ('model' in s) out.model = strOrNull(s.model)
    return out
  })
  return { ...g, value: g.value.filter((s): s is SessionActiveItem => s !== 'unsupported') }
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter(isStr) : []
}

export function guardApprovalPending(v: unknown): Guarded<PendingApproval[]> {
  const raw = isRecord(v) ? v.approvals : v
  return guardList(raw, a => {
    if (!isRecord(a) || !isNonEmptyStr(a.request_id)) return null
    return {
      request_id: a.request_id,
      command: isStr(a.command) ? a.command : '',
      description: isStr(a.description) ? a.description : '',
      choices: strList(a.choices),
      allow_permanent: a.allow_permanent === true
    }
  })
}

export function guardClarifyEvent(v: unknown): ClarifyRequestEvent | null {
  if (!isRecord(v) || v.kind !== 'clarify' || !isNonEmptyStr(v.prompt_id) || !isStr(v.question)) return null
  return {
    kind: 'clarify',
    prompt_id: v.prompt_id,
    execution_generation: isNum(v.execution_generation) ? v.execution_generation : 0,
    question: v.question,
    choices: strList(v.choices),
    multi_select: v.multi_select === true
  }
}

function guardTranscriptRow(v: unknown): TranscriptRow | null {
  if (!isRecord(v) || !isStr(v.role)) return null
  const row: TranscriptRow = { role: v.role, text: strOrNull(v.text) }
  if ('timestamp' in v) row.timestamp = numOrNull(v.timestamp)
  if (v.row_kind === 'message' || v.row_kind === 'compaction') row.row_kind = v.row_kind
  return row
}

export function guardTranscript(v: unknown): Guarded<TranscriptResult | null> {
  if (!isRecord(v) || !isNonEmptyStr(v.session_id)) return { value: null, dropped: 0 }
  const rows = guardList(v.rows, guardTranscriptRow)
  return {
    value: { session_id: v.session_id, rows: rows.value, next_cursor: strOrNull(v.next_cursor) },
    dropped: rows.dropped
  }
}

/**
 * The newest assistant message text in a transcript page, or null. `order` is the order the page was requested in
 * (`session.transcript` `order`: 'oldest' lists oldest first, 'latest' newest first). Compaction rows are skipped.
 */
export function latestAssistantText(
  rows: readonly TranscriptRow[],
  order: 'oldest' | 'latest' = 'oldest'
): string | null {
  const list = order === 'oldest' ? [...rows].reverse() : rows
  for (const r of list) {
    if (r.role !== 'assistant' || r.row_kind === 'compaction') continue
    if (r.text !== null && r.text.trim() !== '') return r.text
  }
  return null
}
