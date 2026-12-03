// Ask-block parser (openspec specs/ask-block-convention). Pure and deterministic; never throws.
//
// Format, at the start of a block reason:
//   ASK: Merge or keep both editions?
//   OPTIONS: keep-both=Keep both, link as related | merge=Merge editions
//   RECOMMEND: keep-both
//   WHY: one sentence
//   <blank line>
//   free-text detail
//
// Resolved details (documented for design.md):
// - CRLF/CR are normalized to LF; leading blank lines are skipped.
// - The labeled block is the run of leading lines shaped `<Label>: value` (label = one word of letters), ended by
//   a blank line or the first unlabeled line; everything after it is `detail`. Labels may come in any order and
//   match case-insensitively; unknown labels are ignored; for a repeated label the first one wins.
// - Without an `ASK:` line with a non-empty value there is no ask block: free-text fallback over the whole reason.
// - Option keys must be lowercase kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`) and unique, labels non-empty; empty
//   `|` segments are ignored. An OPTIONS line that breaks any of these, or that gives fewer than two options, is
//   invalid: the ask shows as a question with a reply box and no buttons (`fallback: 'invalid-options'`).
//   More than four options likewise shows no buttons (`fallback: 'too-many-options'`).
// - Values are trimmed and capped: question 200, option label 60, why 240 characters. A longer value is cut to
//   cap - 1 characters plus "…", so the result never exceeds the cap.
// - RECOMMEND is matched case-insensitively. With valid options it must name an option key, otherwise the options
//   stay and `recommendationUnclear` is set. Without OPTIONS, `yes`/`no` make a yes/no decision; any other value
//   leaves a plain question with `recommendationUnclear` set.
// - Free-text fallback: the question is the first sentence of the reason (up to and including the first `.`, `?`
//   or `!` followed by whitespace or the end, and never past the first line break), capped at 200. Options are
//   never guessed from prose.

export const ASK_LIMITS = Object.freeze({ question: 200, optionLabel: 60, optionCount: 4, why: 240 })

export interface AskOption {
  key: string
  label: string
}

/**
 * - `either-or`: two to four option buttons (`options`), recommended one filled when known.
 * - `yes-no`: Approve / Decline, `recommendation` is 'yes' or 'no'.
 * - `question`: ASK present but no usable options or yes/no: question + reply box + Open thread, no buttons.
 * - `free-text`: no ask block; question is the reason's first sentence; reply box + Open thread, no buttons.
 */
export type AskKind = 'either-or' | 'yes-no' | 'question' | 'free-text'

export type AskFallback = 'no-ask-block' | 'too-many-options' | 'invalid-options'

export interface AskBlock {
  kind: AskKind
  question: string
  options: AskOption[]
  /** An option key (either-or) or 'yes' | 'no' (yes-no); null when none or unclear. */
  recommendation: string | null
  /** RECOMMEND was given but names nothing valid: show "recommendation unclear". */
  recommendationUnclear: boolean
  why: string | null
  /** Text after the labeled block (or the whole reason for free-text), trimmed; shown on expand. */
  detail: string
  /** Why buttons are not shown, when they are not. */
  fallback: AskFallback | null
}

const LABEL_LINE = /^\s*([A-Za-z]+)\s*:(.*)$/
const KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const KNOWN = new Set(['ask', 'options', 'recommend', 'why'])

/** Trims and caps a value at `max` characters, ending with "…" when cut. */
export function capText(s: string, max: number): string {
  const v = s.trim()
  if (v.length <= max) return v
  return `${v.slice(0, max - 1).trimEnd()}…`
}

/** The first sentence of a free-text reason (see header), capped at 200 characters. */
export function firstSentence(text: string): string {
  const firstLine = normalize(text).trim().split('\n')[0] ?? ''
  const m = /^(.*?[.?!])(?:\s|$)/.exec(firstLine)
  return capText(m?.[1] ?? firstLine, ASK_LIMITS.question)
}

function normalize(s: string): string {
  return s.replace(/\r\n?/g, '\n')
}

function freeText(reason: string): AskBlock {
  const detail = normalize(reason).trim()
  return {
    kind: 'free-text',
    question: firstSentence(detail),
    options: [],
    recommendation: null,
    recommendationUnclear: false,
    why: null,
    detail,
    fallback: 'no-ask-block'
  }
}

type OptionsParse = { ok: true; options: AskOption[] } | { ok: false; reason: AskFallback }

function parseOptions(value: string): OptionsParse {
  const segments = value
    .split('|')
    .map(s => s.trim())
    .filter(s => s !== '')
  const options: AskOption[] = []
  const seen = new Set<string>()
  for (const seg of segments) {
    const eq = seg.indexOf('=')
    if (eq < 0) return { ok: false, reason: 'invalid-options' }
    const key = seg.slice(0, eq).trim()
    const label = seg.slice(eq + 1).trim()
    if (!KEY.test(key) || label === '' || seen.has(key)) return { ok: false, reason: 'invalid-options' }
    seen.add(key)
    options.push({ key, label: capText(label, ASK_LIMITS.optionLabel) })
  }
  if (options.length > ASK_LIMITS.optionCount) return { ok: false, reason: 'too-many-options' }
  if (options.length < 2) return { ok: false, reason: 'invalid-options' }
  return { ok: true, options }
}

/** Parses a block reason (or review summary). `null`/empty reasons give an empty free-text block. */
export function parseAskBlock(reason: string | null | undefined): AskBlock {
  if (reason === null || reason === undefined) return freeText('')
  const lines = normalize(reason).split('\n')
  let i = 0
  while (i < lines.length && (lines[i] ?? '').trim() === '') i++
  const fields = new Map<string, string>()
  for (; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (line.trim() === '') break
    const m = LABEL_LINE.exec(line)
    if (m === null) break
    const label = (m[1] ?? '').toLowerCase()
    if (KNOWN.has(label) && !fields.has(label)) fields.set(label, (m[2] ?? '').trim())
  }
  const ask = fields.get('ask')
  if (ask === undefined || ask === '') return freeText(reason)

  const detail = lines.slice(i).join('\n').trim()
  const why = fields.get('why')
  const recommendRaw = (fields.get('recommend') ?? '').toLowerCase()
  const base = {
    question: capText(ask, ASK_LIMITS.question),
    why: why === undefined || why === '' ? null : capText(why, ASK_LIMITS.why),
    detail
  }
  const optionsRaw = fields.get('options')

  if (optionsRaw !== undefined) {
    const parsed = parseOptions(optionsRaw)
    if (!parsed.ok) {
      return {
        ...base,
        kind: 'question',
        options: [],
        recommendation: null,
        recommendationUnclear: false,
        fallback: parsed.reason
      }
    }
    const rec = parsed.options.some(o => o.key === recommendRaw) ? recommendRaw : null
    return {
      ...base,
      kind: 'either-or',
      options: parsed.options,
      recommendation: rec,
      recommendationUnclear: recommendRaw !== '' && rec === null,
      fallback: null
    }
  }

  if (recommendRaw === 'yes' || recommendRaw === 'no') {
    return {
      ...base,
      kind: 'yes-no',
      options: [],
      recommendation: recommendRaw,
      recommendationUnclear: false,
      fallback: null
    }
  }
  return {
    ...base,
    kind: 'question',
    options: [],
    recommendation: null,
    recommendationUnclear: recommendRaw !== '',
    fallback: null
  }
}

/** True when the item shows decision buttons (option buttons or Approve/Decline). */
export function hasDecisionButtons(ask: AskBlock): boolean {
  return ask.kind === 'either-or' || ask.kind === 'yes-no'
}

/**
 * The comment written back when Mason decides: `DECISION: keep-both (Keep both, link as related)` or
 * `DECISION: yes`, followed by a blank line and the trimmed note when one was typed.
 */
export function decisionComment(decision: string, label?: string | null, note?: string | null): string {
  const head = label !== undefined && label !== null && label.trim() !== '' ? `${decision} (${label.trim()})` : decision
  const body = note?.trim() ?? ''
  return body === '' ? `DECISION: ${head}` : `DECISION: ${head}\n\n${body}`
}

export type ReviewRecommendation = 'accept' | 'changes'

/**
 * Review summaries may start with `RECOMMEND: accept|changes` (the chief of staff's rollout, design D5 item 3).
 * Returns the recommendation (null when absent or unknown) and the summary without that line.
 */
export function parseReviewSummary(summary: string | null | undefined): {
  recommendation: ReviewRecommendation | null
  text: string
} {
  const text = normalize(summary ?? '').trim()
  const m = /^recommend\s*:\s*(\S*)\s*(?:\n|$)/i.exec(text)
  if (m === null) return { recommendation: null, text }
  const v = (m[1] ?? '').toLowerCase()
  const recommendation = v === 'accept' || v === 'changes' ? v : null
  return { recommendation, text: text.slice(m[0].length).trim() }
}
