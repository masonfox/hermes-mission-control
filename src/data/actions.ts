// The write side (mission-control-data-access "Allow-listed write actions only"). Every function performs exactly
// one allow-listed call and is reached only from a user action (the last-visit update aside). Gateway writes are
// marked as explicit user actions (`spawnPriority: 'foreground'`); the Desktop client attaches the session itself
// for respond/submit, which is an acceptable, user-initiated attach.
import type { StateResponse } from '../core/types.ts'
import type { HostLike, RestLike, Route } from './host.ts'

export type StateOp =
  | { op: 'snooze'; key: string; until: number }
  | { op: 'unsnooze'; key: string }
  | { op: 'archive'; key: string }
  | { op: 'unarchive'; key: string }
  | { op: 'set_last_visit'; at: number }

export interface AnswerBody {
  event_id: number | null
  decision: string
  label?: string
  note?: string
}

export interface ReviewBody {
  event_id: number | null
  action: 'accept' | 'changes'
  note?: string
}

/** Send & resume (text) or Resume without reply (no text): comment once since the block event, then unblock. */
export interface ResumeBody {
  event_id: number | null
  text?: string
}

/** What POST /cards/{id}/resume returns: the card status after the unblock (ready, or todo with open parents). */
export interface ResumeResult {
  ok: boolean
  card?: { id: string; status: string }
}

export const WRITE_METHODS = Object.freeze(['approval.respond', 'inbox.read', 'prompt.submit'] as const)

const FOREGROUND = { spawnPriority: 'foreground' } as const

export interface Actions {
  // `profile` is the row's own route (the descriptor it was read through), or a bare name resolved by `routeFor`.
  /** Allow = 'once', Deny = 'deny'. */
  respondApproval: (profile: Route, sessionId: string, requestId: string, choice: 'once' | 'deny') => Promise<unknown>
  setRead: (profile: Route, sessionId: string, read: boolean) => Promise<unknown>
  /** Continue a finished report's run. Refuses (without calling) while the run is still going. */
  submitReply: (
    profile: Route,
    item: { session_id: string; running: boolean },
    text: string,
    submissionId: string
  ) => Promise<unknown>
  putState: (op: StateOp) => Promise<StateResponse>
  answerCard: (cardId: string, body: AnswerBody) => Promise<unknown>
  replyCard: (cardId: string, body: { event_id: number | null; text: string }) => Promise<unknown>
  reviewCard: (cardId: string, body: ReviewBody) => Promise<unknown>
  resumeCard: (cardId: string, body: ResumeBody) => Promise<ResumeResult>
}

export function createActions(opts: { host: HostLike; rest: RestLike; routeFor: (profile: Route) => Route }): Actions {
  const { host, rest, routeFor } = opts
  const card = (id: string, verb: string) => `/cards/${encodeURIComponent(id)}/${verb}`
  return {
    respondApproval: (profile, sessionId, requestId, choice) =>
      host.requestProfile(
        routeFor(profile),
        'approval.respond',
        { session_id: sessionId, prompt_id: requestId, choice },
        undefined,
        FOREGROUND
      ),
    setRead: (profile, sessionId, read) =>
      host.requestProfile(routeFor(profile), 'inbox.read', { session_id: sessionId, read }, undefined, FOREGROUND),
    submitReply: async (profile, item, text, submissionId) => {
      if (item.running) throw new Error('run still going')
      const body = text.trim()
      if (body === '') throw new Error('empty reply')
      return host.requestProfile(
        routeFor(profile),
        'prompt.submit',
        { session_id: item.session_id, text: body, submission_id: submissionId },
        undefined,
        FOREGROUND
      )
    },
    putState: op => rest<StateResponse>('/state', { method: 'PUT', body: op }),
    answerCard: (id, body) => rest(card(id, 'answer'), { method: 'POST', body }),
    replyCard: (id, body) => rest(card(id, 'reply'), { method: 'POST', body }),
    reviewCard: (id, body) => rest(card(id, 'review'), { method: 'POST', body }),
    resumeCard: (id, body) => rest<ResumeResult>(card(id, 'resume'), { method: 'POST', body })
  }
}
