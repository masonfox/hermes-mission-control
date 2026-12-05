// Inline styles of the report viewer (reports-feed "Reports open in a viewer"): the dialog, its header, the run rail,
// the footer and the phone sheet. Theme variables only. Hover, focus-visible and the table frame cannot be inline;
// they are rules in page-style.tsx keyed on the data-mc-* attributes below.
import type { CSSProperties } from 'react'
import { color } from './styles.ts'

export const VIEWER_ATTR = 'data-mc-viewer'
export const VBODY_ATTR = 'data-mc-vbody'
export const RUN_ATTR = 'data-mc-run'
export const ICON_ATTR = 'data-mc-icon'
/** Phone viewer parts the short-viewport rules in page-style.tsx rearrange (landscape). */
export const VNARROW_ATTR = 'data-mc-vnarrow'
export const VHEAD_ATTR = 'data-mc-vhead'
export const VSTEP_ATTR = 'data-mc-vstep'
export const VCLOSE_ATTR = 'data-mc-vclose'
export const VACTIONS_ATTR = 'data-mc-vactions'
export const VHINT_ATTR = 'data-mc-vhint'
/** The viewer footer's Mark all read button: its own full row on the phone (portrait), one of the row in landscape. */
export const MARKALL_ATTR = 'data-mc-markall'
/** The phone sheet's pinned action area (disabled look, landscape flow). */
export const SHEET_ACTIONS_ATTR = 'data-mc-sheet-actions'
/** The phone footer's link buttons (Open thread, Mark unread, Archive); `quiet` ones take the secondary ink. */
export const FLINK_ATTR = 'data-mc-flink'

/**
 * The phone viewer is a full-screen sheet over the host window. The host draws its titlebar tool clusters (sidebar
 * toggle and badge on the left, settings / layout / swap / panel toggle on the right) as `fixed z-70` layers above
 * this viewer's z-50 scrim, in a 44 px touch band, so the sheet starts below that band. `--titlebar-height` is the
 * host's own band height where it is defined (0 inside a contributed window shell), hence the 44 px floor.
 */
export const PHONE_TOP_CLEARANCE = 'max(var(--titlebar-height, 0px), 44px)'
/** Pulls a 44 px tap box out past the 14 px content margin so its 24 px icon's stroke sits near the margin (the ‹ tip is drawn 2 px left of centre; the ✕ reaches 6 px short of its box). */
const GLYPH_PULL = -11

/** The rail's width on desktop (design 3.2). */
const RAIL_WIDTH = 216

export const v = {
  /** The scrim: a fixed layer over the window; the page behind is inert and its scroll is locked. */
  scrim: (narrow: boolean): CSSProperties => ({
    position: 'fixed',
    inset: 0,
    zIndex: 50,
    display: 'grid',
    placeItems: 'center',
    boxSizing: 'border-box',
    padding: narrow ? `${PHONE_TOP_CLEARANCE} 0 0` : 24,
    background: narrow ? 'var(--ui-bg-chrome)' : 'var(--ui-shadow)'
  }),
  dialog: (narrow: boolean, hasRail: boolean): CSSProperties => ({
    position: 'relative',
    boxSizing: 'border-box',
    width: narrow ? '100%' : 'min(880px, 100%)',
    height: narrow ? '100%' : 'min(88vh, 840px)',
    background: 'var(--ui-bg-chrome)',
    color: color.primary,
    fontSize: 13,
    lineHeight: 1.45,
    border: narrow ? 0 : `1px solid ${color.strokeStrong}`,
    borderRadius: narrow ? 0 : 6,
    boxShadow: narrow ? 'none' : '0 16px 48px var(--ui-shadow)',
    display: 'grid',
    gridTemplateColumns: hasRail && !narrow ? `minmax(0, 1fr) ${RAIL_WIDTH}px` : 'minmax(0, 1fr)',
    gridTemplateRows: 'auto minmax(0, 1fr) auto',
    overflow: 'hidden',
    outline: 'none'
  }),
  head: (narrow: boolean): CSSProperties =>
    narrow
      ? {
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          gap: '2px 6px',
          alignItems: 'start',
          padding: '2px 14px 6px',
          borderBottom: `1px solid ${color.stroke}`,
          minWidth: 0
        }
      : {
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
          padding: '12px 14px 10px',
          borderBottom: `1px solid ${color.stroke}`,
          minWidth: 0
        },
  titleBlock: (narrow: boolean): CSSProperties => ({
    flex: '1 1 auto',
    minWidth: 0,
    ...(narrow ? { gridColumn: 1, gridRow: 1, paddingTop: 8 } : {})
  }),
  title: (narrow: boolean): CSSProperties => ({
    margin: 0,
    fontSize: narrow ? 17 : 15,
    fontWeight: 600,
    lineHeight: 1.3,
    overflowWrap: 'anywhere'
  }),
  meta: (narrow: boolean): CSSProperties => ({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: narrow ? '4px 8px' : '2px 8px',
    marginTop: narrow ? 8 : 3,
    fontSize: narrow ? 13 : 12,
    lineHeight: narrow ? 1.4 : undefined,
    color: narrow ? color.secondary : color.tertiary
  }),
  stepper: (narrow: boolean): CSSProperties =>
    narrow
      ? {
          gridColumn: '1 / span 2',
          gridRow: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          // The 44 px boxes reach 11 px past their glyphs: pull the row out so the ‹ and the Runs label sit on the
          // 14 px content margin, like the title and the text below.
          margin: `0 ${GLYPH_PULL}px 0 -14px`
        }
      : { display: 'flex', alignItems: 'center', gap: 2, flex: '0 0 auto' },
  pos: (narrow: boolean): CSSProperties => ({
    fontSize: narrow ? 13 : 12,
    color: narrow ? color.secondary : color.tertiary,
    padding: '0 6px',
    whiteSpace: 'nowrap',
    textAlign: 'center',
    flex: narrow ? '1 1 auto' : '0 0 auto',
    minWidth: 64
  }),
  /** The ‹ › ✕ icon buttons: 28 px on desktop, 44 px on the phone (design 6, touch). */
  icon: (narrow: boolean): CSSProperties => ({
    width: narrow ? 44 : 28,
    height: narrow ? 44 : 28,
    padding: 0,
    borderRadius: 6,
    border: '1px solid transparent',
    background: 'transparent',
    color: narrow ? color.primary : color.secondary,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 15,
    lineHeight: 1
  }),
  close: (narrow: boolean): CSSProperties => (narrow ? { gridColumn: 2, gridRow: 1, marginRight: -13 } : {}),
  body: (narrow: boolean): CSSProperties => ({
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    // Phone: room under the last line so it rests clear of the footer's fade, not under it.
    padding: narrow ? '14px 14px 36px' : '14px 18px 20px',
    minWidth: 0,
    outline: 'none'
  }),
  foot: (narrow: boolean): CSSProperties => ({
    borderTop: `1px solid ${color.stroke}`,
    padding: narrow ? '10px 14px calc(10px + env(safe-area-inset-bottom, 0px))' : '8px 14px',
    display: 'grid',
    gap: 8,
    background: 'var(--ui-bg-chrome)',
    minWidth: 0,
    // Phone: a fade of the sheet's own colour over the end of the scroll area, so text going under the footer
    // dissolves instead of being cut at a hard line.
    ...(narrow ? { position: 'relative', boxShadow: '0 -16px 14px -2px var(--ui-bg-chrome)' } : {})
  }),
  actions: (narrow: boolean): CSSProperties =>
    narrow
      ? { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, alignItems: 'stretch' }
      : { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  spacer: { flex: '1 1 auto' } as CSSProperties,
  hint: { fontSize: 11, color: color.tertiary } as CSSProperties,
  // Rail
  rail: {
    gridColumn: 2,
    gridRow: '1 / span 3',
    borderLeft: `1px solid ${color.stroke}`,
    display: 'grid',
    gridTemplateRows: 'auto minmax(0, 1fr)',
    minHeight: 0,
    // NOT --ui-base: in the host that is the INK colour (--ui-base = --theme-foreground; --ui-text-primary derives from
    // it), so it painted the rail light peach on dark themes. --ui-bg-elevated is a surface step above the dialog.
    background: 'var(--ui-bg-elevated)'
  } as CSSProperties,
  railHead: {
    padding: '12px 12px 8px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline'
  } as CSSProperties,
  railTitle: {
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: color.tertiary,
    margin: 0
  } as CSSProperties,
  railList: {
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    padding: '0 6px 8px',
    display: 'grid',
    alignContent: 'start',
    gap: 1,
    margin: 0,
    listStyle: 'none'
  } as CSSProperties,
  run: (current: boolean, unread: boolean, narrow: boolean): CSSProperties => ({
    display: 'grid',
    gridTemplateColumns: '14px minmax(0, 1fr) auto',
    alignItems: 'center',
    gap: 4,
    width: '100%',
    textAlign: 'left',
    border: 0,
    background: current ? 'var(--ui-row-active-background)' : 'transparent',
    borderRadius: 4,
    padding: '6px',
    minHeight: narrow ? 44 : 30,
    cursor: 'pointer',
    color: current || unread ? color.primary : color.secondary,
    fontSize: 12,
    fontWeight: current || unread ? 600 : 400
  }),
  runWhen: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as CSSProperties,
  /** The state word (latest, running). On the current run's tint it is secondary text, which keeps its contrast. */
  runWord: (current: boolean): CSSProperties => ({
    fontSize: 11,
    fontWeight: 400,
    color: current ? color.secondary : color.tertiary
  }),
  more: { padding: '4px 6px' } as CSSProperties,
  /** The phone's Runs sheet: the same list as the rail, a bottom sheet inside the full-screen viewer. */
  sheet: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 0,
    maxHeight: '70%',
    overflow: 'auto',
    background: 'var(--ui-bg-elevated)',
    border: `1px solid ${color.strokeStrong}`,
    borderRadius: '6px 6px 0 0',
    boxShadow: '0 12px 32px var(--ui-shadow)',
    padding: 6,
    zIndex: 5
  } as CSSProperties,
  sheetHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '2px 4px 6px 8px'
  } as CSSProperties,
  // Body states
  skel: (w: string, h = 10, mt = 8): CSSProperties => ({
    height: h,
    width: w,
    borderRadius: 4,
    background: color.panel,
    margin: `${mt}px 0`
  }),
  markdown: { fontSize: 14, lineHeight: 1.55, color: color.secondary, minWidth: 0 } as CSSProperties,
  dotUnread: {
    display: 'inline-block',
    width: 7,
    height: 7,
    borderRadius: 999,
    background: color.accent
  } as CSSProperties,
  // List
  groupSummary: {
    color: color.secondary,
    marginTop: 3,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  } as CSSProperties,
  skelRow: { padding: '10px 12px 10px 34px', borderBottom: `1px solid ${color.stroke}` } as CSSProperties
}
