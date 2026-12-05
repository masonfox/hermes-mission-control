// Inline style objects. Theme variables only (light, dark and custom skins); amber (--ui-yellow) means stale only,
// accent means "waiting on you", red means failure.
import type { CSSProperties } from 'react'
import type { NeedsYouItem } from '../core/classify.ts'
import type { JobStatusVM } from '../core/page-model.ts'

/** A phone job's state (JobStatusVM tone): the pill tint and its leading dot. */
type JobTone = JobStatusVM['tone']
const TONE_COLOR: Record<JobTone, string> = {
  ok: 'var(--ui-green)',
  bad: 'var(--ui-red)',
  neutral: 'var(--ui-text-quaternary)'
}

export const color = {
  primary: 'var(--ui-text-primary)',
  secondary: 'var(--ui-text-secondary)',
  tertiary: 'var(--ui-text-tertiary)',
  quaternary: 'var(--ui-text-quaternary)',
  accent: 'var(--ui-accent)',
  stale: 'var(--ui-yellow)',
  failure: 'var(--ui-red)',
  stroke: 'var(--ui-stroke-tertiary)',
  strokeStrong: 'var(--ui-stroke-secondary)',
  panel: 'var(--ui-bg-quaternary)',
  hover: 'var(--ui-row-hover-background)'
} as const

/** Needs-you type pills (needs-you-queue "Type pills are color-coded by kind"): one host-theme token per kind, the
 * single source of truth for list rows (desktop and phone), the phone sheet header and Snoozed rows. Red stays
 * failure-only and amber (--ui-yellow) stays stale-only, so neither is used for anything but Failed / the age tint.
 * Approval has no host hue of its own: it is a mix of the accent and red tokens (a violet that tracks the skin),
 * kept out of the reserved colors. Clarify has no hue (the neutral tertiary-on-stroke box it always had). */
export type PillKind = NeedsYouItem['kind']
export const PILL_TOKEN: Record<PillKind, string | null> = {
  failed: 'var(--ui-red)',
  approval: 'color-mix(in srgb, var(--ui-accent) 55%, var(--ui-red))',
  decision: 'var(--ui-accent)',
  review: 'var(--ui-green)',
  clarify: null
}

/** The pill's text is the token mixed toward the primary text color so it clears 4.5:1 on its own tint in light and
 * dark themes (the raw hue alone does not, e.g. green on white). */
const PILL_TEXT_MIX = 68

/** The type pill for a kind: a 12% tint of the token, a 1px border at 35%, label text always shown. `phone` is the
 * phone header's variant (regular weight, never shrunk by a long bot name). */
export function pillStyle(kind: PillKind, phone = false): CSSProperties {
  const token = PILL_TOKEN[kind]
  const base: CSSProperties = {
    fontSize: 11,
    fontWeight: phone ? 400 : 600,
    borderRadius: 4,
    padding: '0 5px',
    lineHeight: '16px',
    ...(phone ? { flexShrink: 0 } : {})
  }
  if (token === null) {
    return { ...base, color: color.secondary, border: `1px solid ${color.stroke}` }
  }
  return {
    ...base,
    color: `color-mix(in srgb, ${token} ${PILL_TEXT_MIX}%, var(--ui-text-primary))`,
    background: `color-mix(in srgb, ${token} 12%, transparent)`,
    border: `1px solid color-mix(in srgb, ${token} 35%, transparent)`
  }
}

export const s = {
  page: (narrow: boolean): CSSProperties => ({
    maxWidth: 880,
    margin: '0 auto',
    padding: narrow ? '16px 16px 32px' : '28px 32px 40px',
    color: color.primary,
    fontSize: 13,
    lineHeight: 1.45,
    outline: 'none',
    boxSizing: 'border-box',
    width: '100%'
  }),
  scroller: { height: '100%', overflowY: 'auto', overflowX: 'hidden' } as CSSProperties,
  headline: (narrow: boolean): CSSProperties => ({
    fontSize: narrow ? 18 : 21,
    fontWeight: 600,
    lineHeight: 1.3,
    margin: '0 0 8px',
    color: color.primary
  }),
  toolbar: (narrow: boolean): CSSProperties => ({
    display: 'flex',
    flexDirection: narrow ? 'column' : 'row',
    alignItems: narrow ? 'stretch' : 'center',
    gap: narrow ? 8 : 12,
    margin: '0 0 20px',
    color: color.tertiary
  }),
  sinceLine: { flex: '1 1 auto', minWidth: 0, color: color.tertiary } as CSSProperties,
  eyebrowRow: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
    margin: '0 0 6px',
    fontSize: 12
  } as CSSProperties,
  eyebrow: {
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: color.tertiary
  } as CSSProperties,
  section: { margin: '0 0 24px' } as CSSProperties,
  sectionHead: (narrow: boolean): CSSProperties => ({
    display: 'flex',
    flexDirection: narrow ? 'column' : 'row',
    alignItems: narrow ? 'flex-start' : 'baseline',
    justifyContent: 'space-between',
    gap: narrow ? 2 : 12,
    padding: '0 0 8px'
  }),
  sectionTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: color.accent,
    margin: 0
  } as CSSProperties,
  sectionAside: (narrow: boolean): CSSProperties => ({
    fontSize: 12,
    color: color.tertiary,
    textAlign: narrow ? 'left' : 'right',
    minWidth: 0
  }),
  /** One bordered container per section; rows inside are separated by thin lines (the last one has none). */
  sectionBox: {
    border: `1px solid ${color.strokeStrong}`,
    borderRadius: 6,
    overflow: 'hidden'
  } as CSSProperties,
  dim: { color: color.tertiary } as CSSProperties,
  faint: { color: color.quaternary } as CSSProperties,
  small: { fontSize: 12 } as CSSProperties,
  gap: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    color: color.secondary,
    fontSize: 12,
    padding: '6px 12px'
  } as CSSProperties,
  row: {
    position: 'relative',
    borderBottom: `1px solid ${color.stroke}`,
    cursor: 'default'
  } as CSSProperties,
  rowHead: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 8,
    padding: '10px 12px',
    cursor: 'pointer',
    outline: 'none'
  } as CSSProperties,
  rowBody: { flex: '1 1 auto', minWidth: 0 } as CSSProperties,
  rowTrail: { flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 6 } as CSSProperties,
  /** In flight row: status dot | bot | activity (the expand chevron follows at the right edge). */
  botGrid: (narrow: boolean): CSSProperties => ({
    display: 'grid',
    gridTemplateColumns: narrow ? '14px 64px minmax(0, 1fr)' : '14px 76px minmax(0, 1fr)',
    columnGap: 6,
    alignItems: 'baseline'
  }),
  /** Report row: unread dot | title block. */
  reportGrid: { display: 'grid', gridTemplateColumns: '14px minmax(0, 1fr)', alignItems: 'baseline' } as CSSProperties,
  fieldLabel: {
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: color.tertiary
  } as CSSProperties,
  clamp: {
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    color: color.secondary
  } as CSSProperties,
  clampOpen: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: color.secondary } as CSSProperties,
  chip: {
    display: 'inline',
    font: 'inherit',
    fontFamily: 'var(--font-mono, ui-monospace, monospace)',
    fontSize: '0.92em',
    color: color.primary,
    background: 'var(--ui-inline-code-background)',
    border: 'none',
    borderRadius: 4,
    padding: '0 4px',
    margin: 0,
    cursor: 'copy',
    overflowWrap: 'anywhere',
    wordBreak: 'break-all',
    textAlign: 'left'
  } as CSSProperties,
  title: {
    color: color.primary,
    fontWeight: 500,
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word'
  } as CSSProperties,
  cardId: { fontSize: 11, color: color.quaternary, fontWeight: 400, whiteSpace: 'nowrap' } as CSSProperties,
  meta: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '2px 8px',
    fontSize: 12,
    color: color.tertiary,
    marginTop: 2
  } as CSSProperties,
  tag: {
    fontSize: 11,
    fontWeight: 600,
    color: color.secondary,
    border: `1px solid ${color.stroke}`,
    borderRadius: 4,
    padding: '0 5px',
    lineHeight: '16px'
  } as CSSProperties,
  /** Needs-you collapsed row (desktop): type tag | title + meta (the main action and ⋯ follow in the row trail). */
  needsGrid: {
    display: 'grid',
    gridTemplateColumns: '84px minmax(0, 1fr)',
    columnGap: 8,
    alignItems: 'start'
  } as CSSProperties,
  metaLine: { fontSize: 12, color: color.tertiary, marginTop: 2, overflowWrap: 'anywhere' } as CSSProperties,
  question: { color: color.primary, fontWeight: 500, overflowWrap: 'anywhere' } as CSSProperties,
  optionList: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 } as CSSProperties,
  optionItem: {
    display: 'grid',
    gridTemplateColumns: '28px minmax(0, 1fr)',
    color: color.secondary,
    overflowWrap: 'anywhere'
  } as CSSProperties,
  optionKey: { color: color.tertiary, fontWeight: 600 } as CSSProperties,
  recText: { color: color.primary, fontWeight: 600, overflowWrap: 'anywhere', minWidth: 0 } as CSSProperties,
  /** A decision button in the recommends panel: the label wraps over several lines (no single clipped line) and
   * the button grows with it, never wider than the panel. */
  optionBtn: {
    display: 'block',
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    height: 'auto',
    boxSizing: 'border-box',
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    overflow: 'visible',
    textOverflow: 'clip',
    textAlign: 'left',
    lineHeight: 1.3
  } as CSSProperties,
  /** Buttons stacked at full width in the recommends panel. */
  stack: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6 } as CSSProperties,
  line: { color: color.secondary, marginTop: 3, whiteSpace: 'normal', overflowWrap: 'anywhere' } as CSSProperties,
  chevron: (deg: number): CSSProperties => ({
    flex: '0 0 auto',
    marginTop: 4,
    color: color.tertiary,
    transform: `rotate(${deg}deg)`,
    transition: 'transform 120ms ease'
  }),
  expanded: (narrow: boolean): CSSProperties => ({
    display: 'flex',
    flexDirection: narrow ? 'column' : 'row',
    gap: narrow ? 12 : 16,
    padding: narrow ? '0 12px 12px 12px' : '4px 12px 14px 104px'
  }),
  col: { flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 } as CSSProperties,
  recPanel: (narrow: boolean): CSSProperties => ({
    flex: narrow ? '0 0 auto' : '0 0 260px',
    // min-width:0 + overflow-wrap: a long unbroken string can never push the panel past its column.
    minWidth: 0,
    maxWidth: '100%',
    boxSizing: 'border-box',
    overflowWrap: 'anywhere',
    background: color.panel,
    borderRadius: 6,
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 8
  }),
  recHead: {
    minWidth: 0,
    overflowWrap: 'anywhere',
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: color.tertiary
  } as CSSProperties,
  actions: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' } as CSSProperties,
  text: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: color.secondary } as CSSProperties,
  code: {
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    fontFamily: 'var(--font-mono, ui-monospace, monospace)',
    fontSize: 12,
    background: color.panel,
    borderRadius: 4,
    padding: '6px 8px',
    margin: 0,
    color: color.primary
  } as CSSProperties,
  helper: { fontSize: 11, color: color.tertiary } as CSSProperties,
  /** A body shown whole (phone sheet): wraps anywhere, never clamped. */
  fullBody: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: color.secondary, minWidth: 0 } as CSSProperties,
  textarea: { width: '100%', minHeight: 64, resize: 'vertical', boxSizing: 'border-box' } as CSSProperties,
  link: {
    background: 'none',
    border: 'none',
    padding: 0,
    margin: 0,
    font: 'inherit',
    color: color.accent,
    cursor: 'pointer',
    textAlign: 'left'
  } as CSSProperties,
  dotRed: {
    display: 'inline-block',
    width: 6,
    height: 6,
    borderRadius: 999,
    background: color.failure,
    flex: '0 0 auto'
  } as CSSProperties,
  dotUnread: {
    display: 'inline-block',
    width: 7,
    height: 7,
    borderRadius: 999,
    background: color.accent,
    flex: '0 0 auto',
    marginTop: 6
  } as CSSProperties,
  pending: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    fontSize: 12,
    color: color.secondary,
    marginTop: 4
  } as CSSProperties,
  footer: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '4px 14px',
    fontSize: 11,
    color: color.tertiary,
    paddingTop: 10,
    borderTop: `1px solid ${color.stroke}`
  } as CSSProperties,
  empty: { padding: '14px 10px', color: color.secondary } as CSSProperties,

  // ── Phone-only entries (improve-mobile-layout design D1): used only when the host viewport is narrow. The entries
  // above are shared with desktop and are never edited for the phone layout. ──

  /** A hyphenated title word kept on one line (CardTitle keepHyphens). */
  noWrap: { whiteSpace: 'nowrap' } as CSSProperties,
  /** Needs-you collapsed row on phone (design D2): header, title, meta row, action row. */
  phoneCard: { display: 'grid', gap: 4, minWidth: 0 } as CSSProperties,
  /** Phone card header: tag and bot on the left, the wait on the right. */
  phoneCardHead: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    fontSize: 12,
    color: color.tertiary
  } as CSSProperties,
  phoneCardWho: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 } as CSSProperties,
  /** The phone header's bot name: may shrink and break anywhere, so a long unbroken name never pushes the wait out. */
  phoneBot: { minWidth: 0, overflowWrap: 'anywhere' } as CSSProperties,
  /** The wait: the one strong element of the header (stale overrides the color with amber). */
  phoneWait: { flex: '0 0 auto', fontWeight: 600, color: color.secondary, whiteSpace: 'nowrap' } as CSSProperties,
  phoneTitle: { fontSize: 15, lineHeight: 1.35 } as CSSProperties,
  /** The section aside on phone: full width under the title (the In-flight totals chips). */
  phoneAside: {
    fontSize: 12,
    color: color.tertiary,
    textAlign: 'left',
    minWidth: 0,
    alignSelf: 'stretch'
  } as CSSProperties,
  /** In-flight totals on phone: two columns of chips (design D5). */
  chipGrid: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 6 } as CSSProperties,
  totalChip: {
    fontSize: 12,
    lineHeight: '18px',
    color: color.secondary,
    border: `1px solid ${color.strokeStrong}`,
    borderRadius: 6,
    padding: '4px 8px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    minWidth: 0
  } as CSSProperties,
  /** The bot status dot on phone: 8 px, centered on the first text line (tone unchanged, design D6). */
  phoneBotDot: { alignSelf: 'start', marginTop: 5, width: 8, height: 8 } as CSSProperties,
  /** A phone job card (design D7): name and pill on line 1, LAST and NEXT on line 2; cards separated by a line. */
  jobCard: {
    display: 'grid',
    gap: 4,
    padding: '8px 0',
    borderTop: `1px solid ${color.stroke}`
  } as CSSProperties,
  jobCardHead: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    alignItems: 'center',
    columnGap: 8
  } as CSSProperties,
  jobName: { fontSize: 13, fontWeight: 600, color: color.primary, overflowWrap: 'anywhere' } as CSSProperties,
  /** The status pill: tinted by state (ok green, failed red, paused / not run yet neutral with a stroke border). */
  jobPill: (tone: JobTone): CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    fontSize: 11,
    fontWeight: 600,
    lineHeight: '16px',
    padding: '1px 7px',
    borderRadius: 999,
    whiteSpace: 'nowrap',
    color: color.secondary,
    border: `1px solid ${tone === 'neutral' ? color.strokeStrong : `color-mix(in srgb, ${TONE_COLOR[tone]} 55%, transparent)`}`,
    background: tone === 'neutral' ? 'transparent' : `color-mix(in srgb, ${TONE_COLOR[tone]} 16%, transparent)`
  }),
  /** The 6 px dot leading each pill, in the pill's state color (design D6, joint-review amendment A1). */
  jobPillDot: (tone: JobTone): CSSProperties => ({
    display: 'inline-block',
    width: 6,
    height: 6,
    borderRadius: 999,
    flex: '0 0 auto',
    background: TONE_COLOR[tone]
  }),
  jobFields: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', columnGap: 8 } as CSSProperties,
  jobField: { display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 } as CSSProperties,
  jobValue: { fontSize: 13, color: color.secondary, whiteSpace: 'nowrap' } as CSSProperties,
  /** A healthy idle bot collapsed to one quiet line (In flight). */
  quietLine: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '9px 12px',
    fontSize: 12,
    color: color.tertiary
  } as CSSProperties
  /** The phone action row; gridTemplateColumns is set per row (main actions 1fr each, ⋯ 44px). */
}

/** The phone sheet's spacing system (needs-you-queue "Phone sheet actions are pinned, full-width and touch-sized"):
 * one content margin, one gap between buttons, one gap between groups. Every sheet style below reads these. */
export const sp = { margin: 16, gap: 12, group: 24, touch: 44, primary: 48 } as const

/** Phone-sheet styles: the body column, the pinned action area and its groups, the full-width buttons. */
export const ps = {
  /** The scrolling body: text group, then the reply group, `sp.group` apart. */
  body: { display: 'grid', gap: sp.group, alignContent: 'start', minWidth: 0 } as CSSProperties,
  /** A group of related content inside the body (question, options text, why, detail). */
  text: { display: 'grid', gap: sp.gap, minWidth: 0 } as CSSProperties,
  /** The reply group: label, auto-growing field. */
  reply: { display: 'grid', gap: 8, minWidth: 0 } as CSSProperties,
  /** The pinned action area between the body and the Previous / Next footer: groups `sp.group` apart; it scrolls on
   * its own only when the groups outgrow 55% of the viewport height. */
  pinned: {
    display: 'flex',
    flexDirection: 'column',
    gap: sp.group,
    padding: `${sp.gap}px ${sp.margin}px ${sp.margin}px`,
    borderTop: `1px solid ${color.stroke}`,
    background: 'var(--ui-bg-chrome)',
    maxHeight: '55vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    minWidth: 0,
    boxSizing: 'border-box'
  } as CSSProperties,
  /** A group of buttons: `sp.gap` apart. */
  group: { display: 'grid', gap: sp.gap, minWidth: 0 } as CSSProperties,
  /** Two equal columns (Send & resume | Send note, Allow | Deny, Snooze | Open thread). */
  pair: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: sp.gap,
    minWidth: 0
  } as CSSProperties,
  /** A caption directly under a button group. */
  caption: { fontSize: 12, lineHeight: 1.4, color: color.secondary, marginTop: -sp.gap + 6 } as CSSProperties,
  /** A primary action: full width, at least 48 px, the label wraps whole. */
  primaryBtn: {
    width: '100%',
    minWidth: 0,
    minHeight: sp.primary,
    height: 'auto',
    boxSizing: 'border-box',
    whiteSpace: 'normal',
    overflow: 'visible',
    textOverflow: 'clip',
    overflowWrap: 'anywhere',
    lineHeight: 1.3,
    padding: '10px 14px',
    justifyContent: 'center'
  } as CSSProperties,
  /** A stacked decision option: the label left-aligned and whole. */
  optionBtn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 2,
    textAlign: 'left'
  } as CSSProperties,
  /** A choice button's wrapper: positions the "Recommended" badge on the button's top edge. */
  choice: { position: 'relative', minWidth: 0 } as CSSProperties,
  /** The "Recommended" badge: small, on the button's top-right edge, painted on the sheet's own surface. */
  marker: {
    position: 'absolute',
    top: -8,
    right: sp.gap,
    zIndex: 1,
    padding: '0 6px',
    borderRadius: 999,
    fontSize: 11,
    lineHeight: '16px',
    fontWeight: 600,
    letterSpacing: 0.4,
    color: color.accent,
    background: 'var(--ui-bg-chrome)',
    border: `1px solid ${color.accent}`,
    pointerEvents: 'none'
  } as CSSProperties,
  /** A secondary action: outlined, full width of its column, at least 44 px, an icon before the label. */
  secondaryBtn: {
    width: '100%',
    minWidth: 0,
    minHeight: sp.touch,
    height: 'auto',
    boxSizing: 'border-box',
    gap: 8,
    justifyContent: 'center',
    whiteSpace: 'normal',
    overflow: 'visible',
    textOverflow: 'clip',
    border: `1px solid ${color.strokeStrong}`,
    background: 'transparent',
    color: color.primary
  } as CSSProperties,
  /** The outline every non-filled button of the pinned area carries (the host's ghost outline is near-invisible). */
  outline: {
    border: `1px solid ${color.strokeStrong}`,
    background: 'transparent',
    color: color.primary
  } as CSSProperties,
  /** The footer's Previous / Next: a 44 px target whose chevron sits on the content margin. */
  step: { minHeight: sp.touch, minWidth: sp.touch, padding: 0, gap: 4, justifyContent: 'center' } as CSSProperties,
  /** The auto-growing reply field: about two rows to 40% of the sheet, then it scrolls. */
  field: {
    width: '100%',
    minHeight: 64,
    maxHeight: '40vh',
    resize: 'none',
    boxSizing: 'border-box',
    overflowY: 'auto'
  } as CSSProperties
}
