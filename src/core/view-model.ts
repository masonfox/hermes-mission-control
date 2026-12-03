// Pure view-model rules the components render from (design D2, the six mockup fixes). Components call these
// instead of deciding labels, variants, gating or row styling themselves, so the tests cover what renders.
import type { AskBlock, ReviewRecommendation } from './ask-block.ts'
import type { Translate } from './translate.ts'
import { enT } from './translate.ts'

/** The SDK Button variants the page uses: `default` is filled, `outline` is outlined. */
export type ButtonTone = 'default' | 'outline'

export interface DecisionButton {
  /** Stable React key. */
  id: string
  label: string
  variant: ButtonTone
  recommended: boolean
  /** What is written back: an option key, or 'yes' / 'no'. */
  decision: string
  /** The option label recorded with the decision (either/or only). */
  optionLabel: string | null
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
        label: o.label,
        variant: recommended ? 'default' : 'outline',
        recommended,
        decision: o.key,
        optionLabel: o.label
      }
    })
  }
  if (ask.kind === 'yes-no') {
    return (['yes', 'no'] as const).map(d => {
      const recommended = ask.recommendation === d
      return {
        id: `yn:${d}`,
        label: t(d === 'yes' ? 'actions.approve' : 'actions.decline'),
        variant: recommended ? 'default' : 'outline',
        recommended,
        decision: d,
        optionLabel: null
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

export interface ReviewButton {
  id: 'accept' | 'changes'
  label: string
  variant: ButtonTone
  recommended: boolean
}

/** Accept (filled when recommended) and Request changes (filled when recommended). */
export function reviewButtons(rec: ReviewRecommendation | null, t: Translate = enT): ReviewButton[] {
  return (['accept', 'changes'] as const).map(id => ({
    id,
    label: t(id === 'accept' ? 'actions.accept' : 'actions.requestChanges'),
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

/** Fix 4: "Approve with note" and Send need non-whitespace text; the UI says why while disabled. */
export function noteGating(text: string, t: Translate = enT): NoteGating {
  const note = text.trim()
  const has = note !== ''
  return { approveWithNote: has, helper: has ? null : t('needsYou.noteHelper'), showSend: has, note: has ? note : null }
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
