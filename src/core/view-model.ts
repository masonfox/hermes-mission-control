// Pure view-model rules the components render from (design D2, the six mockup fixes). Components call these
// instead of deciding labels, variants, gating or row styling themselves, so the tests cover what renders.
import type { AskBlock, ReviewRecommendation } from './ask-block.ts'
import { decisionNote } from './ask-block.ts'
import type { Translate } from './translate.ts'
import { enT } from './translate.ts'

/** Display guidance for the "<bot> recommends" panel (ask-block skill: one short sentence, short option labels).
 * The parser's caps stay as they are (label 60, rationale 240); the view clamps defensively below them so a long
 * value can never blow up the panel. The full label still travels in the DECISION comment (`optionLabel`). */
export const REC_DISPLAY = Object.freeze({ recommendation: 120, buttonLabel: 40 })

/** Cuts `text` to `max` characters with a trailing "…", at a word boundary when one falls in the last 40% of the cut. */
export function clampWords(text: string, max: number): string {
  const v = text.trim()
  if (v.length <= max) return v
  const cut = v.slice(0, max - 1)
  const sp = cut.lastIndexOf(' ')
  return `${(sp >= Math.floor(max * 0.6) ? cut.slice(0, sp) : cut).trimEnd()}…`
}

/** The recommendation text the panel shows: trimmed and cut to REC_DISPLAY.recommendation characters. */
export function recommendationDisplay(text: string | null): string | null {
  if (text === null) return null
  const v = clampWords(text, REC_DISPLAY.recommendation)
  return v === '' ? null : v
}

/** The SDK Button variants the page uses: `default` is filled, `outline` is outlined. */
export type ButtonTone = 'default' | 'outline'

export interface DecisionButton {
  /** Stable React key. */
  id: string
  /** Button text: clamped to REC_DISPLAY.buttonLabel. */
  label: string
  /** The unclamped label, for the tooltip. */
  fullLabel: string
  variant: ButtonTone
  recommended: boolean
  /** What is written back: an option key, or 'yes' / 'no'. */
  decision: string
  /** The option label recorded with the decision (either/or only). */
  optionLabel: string | null
  /** The option's full text when it is longer than the label (lettered options), else null. */
  optionText: string | null
}

/**
 * Fix 1: one button per option labeled with the option text, the recommended one filled and the others outlined;
 * "Approve" / "Decline" only for a yes/no ask; no buttons for a plain question or a free-text fallback.
 */
export function decisionButtons(ask: AskBlock, t: Translate = enT): DecisionButton[] {
  if (ask.kind === 'either-or') {
    return ask.options.map(o => {
      const recommended = ask.recommendation === o.key
      return {
        id: `opt:${o.key}`,
        label: clampWords(o.label, REC_DISPLAY.buttonLabel),
        fullLabel: o.label,
        variant: recommended ? 'default' : 'outline',
        recommended,
        decision: o.key,
        optionLabel: o.label,
        optionText: o.text ?? null
      }
    })
  }
  if (ask.kind === 'yes-no') {
    return (['yes', 'no'] as const).map(d => {
      const recommended = ask.recommendation === d
      return {
        id: `yn:${d}`,
        label: t(d === 'yes' ? 'actions.approve' : 'actions.decline'),
        fullLabel: t(d === 'yes' ? 'actions.approve' : 'actions.decline'),
        variant: recommended ? 'default' : 'outline',
        recommended,
        decision: d,
        optionLabel: null,
        optionText: null
      }
    })
  }
  return []
}

/** The button the `a` key presses: the recommended decision, or null when there is none. */
export function recommendedDecision(ask: AskBlock, t: Translate = enT): DecisionButton | null {
  return decisionButtons(ask, t).find(b => b.recommended) ?? null
}

/** "Approve with note" exists only for a yes/no ask (on either/or the note rides on the chosen option). */
export function hasApproveWithNote(ask: AskBlock): boolean {
  return ask.kind === 'yes-no'
}

/**
 * The description an expanded decision card shows, each piece at most once. Free-text: `detail` is the whole
 * reason (`question` is only its first sentence), so only `detail` is shown. Structured ASK block: `question` is
 * not part of `detail`, so it is shown, then `detail` when non-empty and different.
 */
export function decisionText(ask: AskBlock): { question: string | null; detail: string | null } {
  if (ask.kind === 'free-text') return { question: null, detail: ask.detail === '' ? null : ask.detail }
  return {
    question: ask.question === '' ? null : ask.question,
    detail: ask.detail === '' || ask.detail === ask.question ? null : ask.detail
  }
}

export interface ReviewButton {
  id: 'accept' | 'changes'
  label: string
  /** The label unclamped (review labels are short, so the same text). */
  fullLabel: string
  variant: ButtonTone
  recommended: boolean
}

/** Accept (filled when recommended) and Request changes (filled when recommended). */
export function reviewButtons(rec: ReviewRecommendation | null, t: Translate = enT): ReviewButton[] {
  return (['accept', 'changes'] as const).map(id => ({
    id,
    label: t(id === 'accept' ? 'actions.accept' : 'actions.requestChanges'),
    fullLabel: t(id === 'accept' ? 'actions.accept' : 'actions.requestChanges'),
    variant: rec === id ? 'default' : 'outline',
    recommended: rec === id
  }))
}

export interface ReplyBoxState {
  value: string
  showSend: boolean
}

/** Fix 3: every reply box (decision and report) starts empty: the placeholder is the only text, and no Send. */
export function replyBoxInitialState(): ReplyBoxState {
  return { value: '', showSend: false }
}

export interface NoteGating {
  /** "Approve with note" is enabled. */
  approveWithNote: boolean
  /** Helper shown while it is disabled ("Type a note to enable"), else null. */
  helper: string | null
  /** Send is shown only once text is typed. */
  showSend: boolean
  /** The trimmed note recorded with a decision, or null. */
  note: string | null
}

/** Fix 4: "Approve with note" and Send need non-whitespace text; the UI says why while disabled ("Type a reply to
 * enable"). `showSend` is used by the report reply box only; Needs-you send buttons are always shown (sendButtons). */
export function noteGating(text: string, t: Translate = enT): NoteGating {
  const note = text.trim()
  const has = note !== ''
  return {
    approveWithNote: has,
    helper: has ? null : t('needsYou.replyHelper'),
    showSend: has,
    note: has ? note : null
  }
}

export interface RowTreatment {
  /** 2 px accent bar on the left edge: keyboard focus only. */
  leftBar: boolean
  /** Focus ring: keyboard focus only. */
  ring: boolean
  /** Filled tint: expanded only. */
  tint: boolean
  /** Chevron rotation in degrees: 90 when expanded. */
  chevron: 0 | 90
  /** Inline style tokens (theme variables only). */
  style: { background: string; boxShadow: string; outline: string; outlineOffset: string }
}

export const ROW_TOKENS = Object.freeze({
  bar: 'inset 2px 0 0 0 var(--ui-accent)',
  ring: '1px solid var(--ui-stroke-secondary)',
  tint: 'var(--ui-row-active-background)'
})

/**
 * Fix 5: focus (left accent bar + ring, shown on keyboard use only) and expanded (filled tint + rotated chevron, no
 * bar) use different properties, so a row that is both shows both, distinguishably.
 */
export function rowTreatment(s: { focused: boolean; keyboard: boolean; expanded: boolean }): RowTreatment {
  const kb = s.focused && s.keyboard
  return {
    leftBar: kb,
    ring: kb,
    tint: s.expanded,
    chevron: s.expanded ? 90 : 0,
    style: {
      background: s.expanded ? ROW_TOKENS.tint : 'transparent',
      boxShadow: kb ? ROW_TOKENS.bar : 'none',
      outline: kb ? ROW_TOKENS.ring : 'none',
      outlineOffset: kb ? '2px' : '0'
    }
  }
}

/** The sidebar label: "Mission Control · 3" with items, plain "Mission Control" at zero (the nav row has no badge). */
export function navLabel(count: number, t: Translate = enT): string {
  return count > 0 ? t('nav.withCount', count) : t('nav.label')
}

/** Case-insensitive substring search over an item's searchable text (titles, ids, previews). */
export function matchesQuery(fields: readonly (string | null | undefined)[], query: string): boolean {
  const q = query.trim().toLowerCase()
  if (q === '') return true
  return fields.some(f => typeof f === 'string' && f.toLowerCase().includes(q))
}

// ── Resume actions (needs-you-queue "Send & resume", "Send note", "Resume without reply"; design D1, D3) ──

/** The three card writes a blocked card offers besides its decision buttons. */
export type ResumeKind = 'resume' | 'note' | 'resume-only'

/** The status a resume is expected to leave the card in: todo while a parent is still open, else ready. */
export function predictedStatus(openParents: number): 'ready' | 'todo' {
  return openParents > 0 ? 'todo' : 'ready'
}

/**
 * The status message, naming the resulting status: "Sent · librarian will resume", "Sent · back to todo, waits on
 * 1 card", "Sent · stays blocked", "Resumed · librarian will pick it up". `bot` is the raw profile name.
 */
export function resumeStatusText(kind: ResumeKind, bot: string, openParents: number, t: Translate = enT): string {
  if (kind === 'note') return t('needsYou.statusNote')
  if (kind === 'resume-only') {
    return openParents > 0 ? t('needsYou.statusResumedTodo', openParents) : t('needsYou.statusResumedReady', bot)
  }
  return openParents > 0 ? t('needsYou.statusSentTodo', openParents) : t('needsYou.statusSentReady', bot)
}

/**
 * The status message of a decision, naming the resulting status: "<label> · librarian will resume", or "<label> · back
 * to todo, waits on 1 card" while a parent is still open. `bot` is the raw profile name.
 */
export function decisionStatusText(label: string, bot: string, openParents: number, t: Translate = enT): string {
  return openParents > 0
    ? t('needsYou.statusDecisionTodo', label, openParents)
    : t('needsYou.statusDecisionReady', label, bot)
}

/** The status message of a review action: "<label> · card will be marked done" or "<label> · back to <bot>". */
export function reviewStatusText(label: string, action: 'accept' | 'changes', bot: string, t: Translate = enT): string {
  return action === 'accept' ? t('needsYou.statusReviewAccept', label) : t('needsYou.statusReviewChanges', label, bot)
}

/**
 * After a resume was sent: the message stating the actual status when it differs from the prediction, else null.
 * A todo the page did not predict has an unknown number of open parents, so it is not counted.
 */
export function resumeCorrectionText(
  predictedOpenParents: number,
  actualStatus: string | null | undefined,
  bot: string,
  t: Translate = enT
): string | null {
  if (typeof actualStatus !== 'string' || actualStatus === '') return null
  if (actualStatus === predictedStatus(predictedOpenParents)) return null
  if (actualStatus === 'todo') return t('needsYou.actualTodo')
  if (actualStatus === 'ready') return t('needsYou.actualReady', bot)
  return t('needsYou.actualOther', actualStatus)
}

/** The item kinds the row actions are decided from (a structural subset of classify's NeedsYouItem). */
export type RowItem =
  | { kind: 'decision'; ask: AskBlock; card: { status: string } }
  | { kind: 'review'; recommendation: ReviewRecommendation | null; card: { status: string } }
  | { kind: 'approval' }
  | { kind: 'clarify' }
  | { kind: 'failed' }

/**
 * The main action a collapsed row offers, right-aligned, behaving exactly like the same control in the expanded
 * item: the recommended decision or review button (sent at once), "Reply" (expands and focuses the reply box) when a
 * decision has no recommended button, Allow and Deny for an approval, and Open thread otherwise.
 */
export type RowMainAction =
  | { kind: 'decide'; button: DecisionButton }
  | { kind: 'review'; button: ReviewButton }
  | { kind: 'reply'; label: string }
  | { kind: 'approval'; allow: string; deny: string }
  | { kind: 'open-thread'; label: string }

export function rowMainAction(item: RowItem, t: Translate = enT): RowMainAction {
  switch (item.kind) {
    case 'decision': {
      const b = recommendedDecision(item.ask, t)
      return b === null ? { kind: 'reply', label: t('actions.reply') } : { kind: 'decide', button: b }
    }
    case 'review': {
      const b = reviewButtons(item.recommendation, t).find(x => x.recommended)
      return b === undefined ? { kind: 'reply', label: t('actions.reply') } : { kind: 'review', button: b }
    }
    case 'approval':
      return { kind: 'approval', allow: t('actions.allow'), deny: t('actions.deny') }
    default:
      return { kind: 'open-thread', label: t('actions.openThread') }
  }
}

export interface RowMenuEntry {
  id: 'resume-only'
  label: string
}

/** The ⋯ menu: "Resume without reply" on a blocked card only; nothing (no ⋯ at all) for every other item. */
export function rowMenu(item: RowItem, t: Translate = enT): RowMenuEntry[] {
  if (item.kind === 'decision' && item.card.status === 'blocked') {
    return [{ id: 'resume-only', label: t('actions.resumeWithoutReply') }]
  }
  return []
}

/** True for a blocked card, which gets Send & resume and Send note under its reply box. */
export function isBlockedCard(item: RowItem): boolean {
  return item.kind === 'decision' && item.card.status === 'blocked'
}

export interface SendButtons {
  resume: { label: string; variant: ButtonTone; disabled: boolean }
  note: { label: string; variant: ButtonTone; disabled: boolean }
  /** "Type a reply to enable" while the box is empty, else null. */
  helper: string | null
}

/**
 * Send & resume and Send note are always shown on a blocked card and disabled until the box has non-whitespace
 * text. On a fallback card (no decision buttons) Send & resume is the filled primary action; on a card with
 * decision buttons both are outlined so the recommended option stays the only filled action.
 */
export function sendButtons(text: string, hasButtons: boolean, t: Translate = enT): SendButtons {
  const empty = text.trim() === ''
  return {
    resume: { label: t('actions.sendResume'), variant: hasButtons ? 'outline' : 'default', disabled: empty },
    note: { label: t('actions.sendNote'), variant: 'outline', disabled: empty },
    helper: empty ? t('needsYou.replyHelper') : null
  }
}

/**
 * The note sent with a decision: the option's full text (so the bot sees the whole choice, not a cut label like
 * "disca…"), then any typed text. Null when there is neither (decision.md coordinator condition (a)).
 */
export function answerNote(button: DecisionButton, typed: string | null): string | null {
  const note =
    button.optionLabel === null
      ? (typed ?? '').trim()
      : decisionNote(
          {
            key: button.decision,
            label: button.optionLabel,
            ...(button.optionText === null ? {} : { text: button.optionText })
          },
          typed
        )
  return note === '' ? null : note
}

/** The recommendation a collapsed row names after "Rec:": the recommended option or review action, else null. */
export function recLabel(item: RowItem, t: Translate = enT, full = false): string | null {
  const main = rowMainAction(item, t)
  if (main.kind === 'decide' || main.kind === 'review') return full ? main.button.fullLabel : main.button.label
  return null
}

/**
 * The collapsed row's meta line, "<bot> · waiting <d> · <ask or summary> · Rec: <recommendation>.": `lead` is the
 * bot and wait (the wait alone turns amber when stale; at phone width they share the tag's line) and `rest` the
 * ask and recommendation (null when there is neither). The bot is the lowercase profile name.
 */
export function rowMeta(
  v: { botName: string; wait: string; line: string | null; rec: string | null },
  t: Translate = enT
): {
  bot: string
  wait: string
  rest: string | null
} {
  const parts: string[] = []
  if (v.line !== null && v.line !== '') parts.push(v.line)
  if (v.rec !== null) parts.push(t('needsYou.rec', /[.?!…]$/.test(v.rec) ? v.rec : `${v.rec}.`))
  return { bot: v.botName, wait: v.wait, rest: parts.length === 0 ? null : parts.join(' · ') }
}
