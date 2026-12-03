// Gateway (canonical session authority) shapes the page reads, from docs/research/gateway-contracts.md Part A
// (hermes-agent v0.23.6). Epoch timestamps are seconds (delivered_at is a float).

/** One `inbox.list` item. `profile` is added by the page (the profile the request was routed to). */
export interface InboxItem {
  profile: string
  session_id: string
  job_id: string
  job_name: string
  /** Delivery epoch in seconds (float). */
  delivered_at: number
  /** First 280 characters of the report. */
  preview: string
  unread: boolean
  /** The run has not finished; reply is disabled while true. */
  running: boolean
}

export interface InboxListResult {
  items: InboxItem[]
  unread_count: number
}

export type SessionActiveStatus = 'waiting' | 'working' | 'starting' | 'idle'

/** One `session.active_list` row (fields the page uses). */
export interface SessionActiveItem {
  id: string
  title: string | null
  source: string
  status: SessionActiveStatus
  last_active: number | null
  started_at: number | null
  message_count?: number
  model?: string | null
}

export interface SessionActiveListResult {
  sessions: SessionActiveItem[]
}

/** One `approval.pending` entry. The command and description are redacted by the gateway. */
export interface PendingApproval {
  request_id: string
  command: string
  description: string
  choices: string[]
  allow_permanent: boolean
}

export interface ApprovalPendingResult {
  approvals: PendingApproval[]
}

/** `clarify.request` event payload (only delivered for sessions this connection is attached to). */
export interface ClarifyRequestEvent {
  kind: 'clarify'
  prompt_id: string
  execution_generation: number
  question: string
  choices: string[]
  multi_select: boolean
}

export interface TranscriptRow {
  role: string
  text: string | null
  timestamp?: number | null
  row_kind?: 'message' | 'compaction'
}

export interface TranscriptResult {
  session_id: string
  rows: TranscriptRow[]
  next_cursor?: string | null
}

/**
 * What the page gathered for one `waiting` session of one profile: the active_list row, the approvals
 * (`null` when `approval.pending` failed or was not called), and the latest clarify event seen for it, if any.
 */
export interface WaitingSession {
  profile: string
  session: SessionActiveItem
  approvals: PendingApproval[] | null
  clarify: ClarifyRequestEvent | null
}
