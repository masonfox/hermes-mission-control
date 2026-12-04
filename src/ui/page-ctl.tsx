// Page-level controller shared by the rows: focus/expand state, the undo queue, snooze/state writes, Open thread
// and toasts. Provided by <Page>; rows read it through usePage().
import { createContext, useContext } from 'react'
import type { ReportGroupVM } from '../core/report-groups.ts'
import type { SnoozeChoice } from '../core/snooze.ts'
import type { Translate } from '../core/translate.ts'
import type { ResumeKind } from '../core/view-model.ts'
import type { AnswerBody, ResumeBody, ReviewBody, StateOp } from '../data/actions.ts'
import type { Route } from '../data/host.ts'

/**
 * Every card write started from Needs you is held for 10 seconds (design D3): decisions, review actions, Send note
 * (`note`, comment only), Send & resume and Resume without reply (`resume`, comment once then unblock, or unblock
 * only). `draft` is the typed text the write consumed: Undo, or a write that changed nothing, puts it back.
 */
export type HeldAction = (
  | { kind: 'answer'; cardId: string; body: AnswerBody }
  | { kind: 'review'; cardId: string; body: ReviewBody }
  | { kind: 'note'; cardId: string; body: { event_id: number | null; text: string } }
  | {
      kind: 'resume'
      resume: Exclude<ResumeKind, 'note'>
      cardId: string
      body: ResumeBody
      /** Raw profile name, for the correction message. */
      bot: string
      /** The open-parent count the held message predicted from. */
      openParents: number
    }
) & { draft?: string }

/** A resume whose comment was written but whose unblock failed: the row offers "Retry resume" (same body). */
export interface ResumeFailure {
  message: string
  retry: HeldAction & { kind: 'resume' }
}

export interface PageCtl {
  t: Translate
  narrow: boolean
  /** Epoch seconds, ticking. */
  now: number
  focusedId: string | null
  keyboard: boolean
  /** At most one Needs-you item is expanded at a time (single expanded item). */
  isExpanded: (id: string) => boolean
  /** Click or Enter on a row head: expands it (collapsing any other) or collapses it. */
  activate: (id: string) => void
  /** Opens a report type's viewer on its latest run (a click, Enter or Space on its row). */
  openReport: (group: ReportGroupVM) => void
  /** The collapsed row's "Reply": expands the item and puts focus in its reply box. */
  openReply: (id: string) => void
  /** The item whose reply box takes focus when it mounts (set by openReply), else null. */
  replyFocus: string | null
  setFocused: (id: string) => void
  registerRow: (id: string, el: HTMLElement | null) => void
  snoozeOpen: string | null
  setSnoozeOpen: (key: string | null) => void
  /** Item key -> the held message ("Keep both · sending in 10 seconds", "Sent · librarian will resume"). */
  pending: ReadonlyMap<string, string>
  /** Item key -> a resume whose unblock failed after its comment was written. */
  failures: ReadonlyMap<string, ResumeFailure>
  retryResume: (itemKey: string) => void
  /** Item key -> label of a decision/review already sent and not yet reconciled (controls stay disabled). */
  sending: ReadonlyMap<string, string>
  /** The typed note of an item's decision/review panel, shared with the `a` shortcut ('' when none). */
  draft: (itemKey: string) => string
  setDraft: (itemKey: string, text: string) => void
  /** Holds a card write for 10 s. `label` names it while sending; `message` is the held text (defaults to
   * "<label> · sending in 10 seconds"). */
  hold: (itemKey: string, action: HeldAction, label: string, message?: string) => void
  undo: (itemKey: string) => void
  snooze: (itemKey: string, choice: SnoozeChoice) => void
  stateOp: (op: StateOp) => Promise<boolean>
  /** Marks the report read in the native Inbox, then archives it; either failure is toasted. */
  archiveReport: (profile: Route, sessionId: string, key: string) => Promise<boolean>
  /** Opens the session in a tab; with no session, navigates to `fallbackPath` when given, else explains. */
  openThread: (sessionId: string | null, profile: string | null, fallbackPath?: string) => void
  /** Copies a chip's exact text and confirms with "Copied" (or explains how to copy when the clipboard is unavailable). */
  copy: (text: string, select?: () => void) => void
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
