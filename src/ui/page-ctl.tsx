// Page-level controller shared by the rows: focus/expand state, the undo queue, snooze/state writes, Open thread
// and toasts. Provided by <Page>; rows read it through usePage().
import { createContext, useContext } from 'react'
import type { SnoozeChoice } from '../core/snooze.ts'
import type { Translate } from '../core/translate.ts'
import type { AnswerBody, ReviewBody, StateOp } from '../data/actions.ts'
import type { Route } from '../data/host.ts'

export type HeldAction =
  | { kind: 'answer'; cardId: string; body: AnswerBody }
  | { kind: 'review'; cardId: string; body: ReviewBody }

export interface PageCtl {
  t: Translate
  narrow: boolean
  /** Epoch seconds, ticking. */
  now: number
  focusedId: string | null
  keyboard: boolean
  isExpanded: (id: string) => boolean
  /** Click or Enter on a row head. */
  activate: (id: string) => void
  setFocused: (id: string) => void
  registerRow: (id: string, el: HTMLElement | null) => void
  snoozeOpen: string | null
  setSnoozeOpen: (key: string | null) => void
  /** Item key -> label of the held decision/review ("Keep both"). */
  pending: ReadonlyMap<string, string>
  /** Item key -> label of a decision/review already sent and not yet reconciled (controls stay disabled). */
  sending: ReadonlyMap<string, string>
  /** The typed note of an item's decision/review panel, shared with the `a` shortcut ('' when none). */
  draft: (itemKey: string) => string
  setDraft: (itemKey: string, text: string) => void
  hold: (itemKey: string, action: HeldAction, label: string) => void
  undo: (itemKey: string) => void
  snooze: (itemKey: string, choice: SnoozeChoice) => void
  stateOp: (op: StateOp) => Promise<boolean>
  /** Marks the report read in the native Inbox, then archives it; either failure is toasted. */
  archiveReport: (profile: Route, sessionId: string, key: string) => Promise<boolean>
  /** Opens the session in a tab; with no session, navigates to `fallbackPath` when given, else explains. */
  openThread: (sessionId: string | null, profile: string | null, fallbackPath?: string) => void
  toast: (kind: 'error' | 'info' | 'success' | 'warning', message: string) => void
  refresh: (what: 'summary' | 'state' | 'gateway') => void
  filterToBot: (bot: string) => void
}

export const PageCtx = createContext<PageCtl | null>(null)

export function usePage(): PageCtl {
  const v = useContext(PageCtx)
  if (v === null) throw new Error('Mission Control page context missing')
  return v
}
