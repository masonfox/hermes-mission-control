// The phone sheet shell (mission-control-page "Phone sheets"): the Reports viewer's full-height sheet pattern, reused
// for Needs-you items and In-flight bots. A fixed scrim below the host's titlebar band, a dialog with a header (title
// block and a 44 px close target), a scrolling body and a Previous / "n of N" / Next footer. The page behind is made
// inert and its scroll locked by the page while a sheet is open; Tab is trapped here for hosts that ignore `inert`;
// Esc closes. The body is whatever the caller renders (the existing Needs-you panels, the bot's cards and jobs).
import { Button } from '@hermes/plugin-sdk'
import type { ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { useMC } from './context.tsx'
import { usePage } from './page-ctl.tsx'
import { color, ps, s, sp } from './styles.ts'
import {
  ICON_ATTR,
  SHEET_ACTIONS_ATTR,
  VBODY_ATTR,
  VCLOSE_ATTR,
  VHEAD_ATTR,
  VIEWER_ATTR,
  VNARROW_ATTR,
  v
} from './viewer-style.ts'

export const FOCUSABLE =
  'button:not([disabled]),a[href],textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'

/** Every element inside `root`, in document order. */
export function within(root: HTMLElement): HTMLElement[] {
  return [...root.getElementsByTagName('*')].filter((el): el is HTMLElement => el instanceof HTMLElement)
}

/** Keeps Tab and Shift+Tab inside `root`. */
export function trapTab(e: KeyboardEvent, root: HTMLElement): void {
  const items = within(root).filter(el => el.matches(FOCUSABLE) && el.getClientRects().length > 0)
  const first = items[0]
  const last = items[items.length - 1]
  if (first === undefined || last === undefined) {
    e.preventDefault()
    root.focus()
    return
  }
  const active = document.activeElement
  if (active === null || !root.contains(active) || active === root) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
  } else if (e.shiftKey && active === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

export type IconName = 'prev' | 'next' | 'close' | 'caret' | 'clock' | 'thread' | 'resume'

const ICON_PATHS: Record<IconName, string> = {
  prev: 'M12.5 5.5 6 12l6.5 6.5',
  next: 'M9.5 5.5 16 12l-6.5 6.5',
  close: 'M6 6l12 12M18 6 6 18',
  caret: 'M6.5 9.5 12 15l5.5-5.5',
  clock: 'M12 7.5V12l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  thread: 'M5 6h14v10h-8l-4.5 3.5V16H5z',
  resume: 'M8.5 5.5v13l10-6.5z'
}

/** A 24 px stroke icon for the phone sheets: the text glyphs (‹ › ✕ ▾) draw hairline strokes about 5 px wide there. */
export function PhoneIcon(props: { name: IconName; size?: number }) {
  const size = props.size ?? 24
  return (
    <svg aria-hidden="true" fill="none" height={size} viewBox="0 0 24 24" width={size}>
      <path
        d={ICON_PATHS[props.name]}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.25}
      />
    </svg>
  )
}

const TITLE_ID = 'mc-sheet-title'

export function PhoneSheet(props: {
  /** Names the sheet for assistive tech (and tests). */
  label: string
  /** The header's left block: the title and its meta. Rendered inside the element named by the sheet's title id. */
  head: ReactNode
  children: ReactNode
  /** The pinned action area between the scrolling body and the Previous / Next footer (it never scrolls away). */
  actions?: ReactNode
  /** Where this row sits in the list the footer steps through. */
  position: { index: number; total: number }
  onStep: (delta: -1 | 1) => void
  onClose: (viaKeyboard: boolean) => void
  /** Changes with the shown row: the body scrolls back to the top and takes focus. */
  contentKey: string
}) {
  const ctl = usePage()
  const { ctx } = useMC()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const downOnScrim = useRef(false)
  const { index, total } = props.position

  // A new row starts at the top of its content.
  useEffect(() => {
    if (bodyRef.current !== null) bodyRef.current.scrollTop = 0
  }, [props.contentKey])
  useEffect(() => {
    bodyRef.current?.focus({ preventScroll: true })
  }, [])

  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined)
  onKey.current = (e: KeyboardEvent) => {
    const dialog = dialogRef.current
    if (dialog === null) return
    if (e.key === 'Tab') {
      trapTab(e, dialog)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      props.onClose(true)
    }
  }
  useEffect(() => {
    const el = dialogRef.current
    if (el === null) return
    return ctx.addEventListener(el, 'keydown', e => onKey.current(e as KeyboardEvent))
  }, [ctx])

  const stepBtn = (delta: -1 | 1, label: string, icon: IconName) => (
    <Button
      aria-label={label}
      disabled={total < 2}
      onClick={() => props.onStep(delta)}
      size="sm"
      style={ps.step}
      variant="ghost"
    >
      {delta < 0 ? <PhoneIcon name={icon} size={20} /> : null}
      <span>{label}</span>
      {delta > 0 ? <PhoneIcon name={icon} size={20} /> : null}
    </Button>
  )

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the scrim closes the sheet on a press outside it; Esc is the keyboard path.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes the sheet (handled on the dialog itself).
    <div
      {...{ [VIEWER_ATTR]: '', [VNARROW_ATTR]: '', 'data-mc-sheet': '' }}
      onClick={e => {
        if (e.target === e.currentTarget && downOnScrim.current) props.onClose(false)
        downOnScrim.current = false
      }}
      onMouseDown={e => {
        downOnScrim.current = e.target === e.currentTarget
      }}
      style={v.scrim(true)}
    >
      <div
        aria-label={props.label}
        aria-modal="true"
        ref={dialogRef}
        role="dialog"
        style={{
          ...v.dialog(true, false),
          ...(props.actions === undefined ? {} : { gridTemplateRows: 'auto minmax(0, 1fr) auto auto' })
        }}
        tabIndex={-1}
      >
        <div {...{ [VHEAD_ATTR]: '' }} style={{ ...v.head(true), padding: `2px ${sp.margin}px 6px` }}>
          <div id={TITLE_ID} style={v.titleBlock(true)}>
            {props.head}
          </div>
          <span {...{ [VCLOSE_ATTR]: '' }} style={v.close(true)}>
            <button
              {...{ [ICON_ATTR]: '' }}
              aria-label={ctl.t('sheet.close')}
              onClick={() => props.onClose(false)}
              style={v.icon(true)}
              title={ctl.t('sheet.close')}
              type="button"
            >
              <PhoneIcon name="close" />
            </button>
          </span>
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: a scrollable region of arbitrary content; <section> would not be a stop in the Tab order. */}
        <div
          {...{ [VBODY_ATTR]: '' }}
          aria-labelledby={TITLE_ID}
          ref={bodyRef}
          role="region"
          style={{
            ...v.body(true),
            padding:
              props.actions === undefined ? `14px ${sp.margin}px 36px` : `${sp.margin}px ${sp.margin}px ${sp.group}px`,
            display: 'grid',
            gap: 12,
            alignContent: 'start'
          }}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard user must be able to scroll the sheet.
          tabIndex={0}
        >
          {props.children}
        </div>
        {props.actions === undefined ? null : (
          <div {...{ [SHEET_ACTIONS_ATTR]: '' }} style={ps.pinned}>
            {props.actions}
          </div>
        )}
        <footer
          style={{
            ...v.foot(true),
            padding: `4px ${sp.margin}px calc(4px + env(safe-area-inset-bottom, 0px))`,
            ...(props.actions === undefined ? {} : { boxShadow: 'none' }),
            gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
            alignItems: 'center',
            gap: 6
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
            {stepBtn(-1, ctl.t('sheet.previous'), 'prev')}
          </div>
          <span aria-live="polite" style={{ ...s.small, color: color.secondary, whiteSpace: 'nowrap' }}>
            {ctl.t('sheet.position', index + 1, total)}
          </span>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>{stepBtn(1, ctl.t('sheet.next'), 'next')}</div>
        </footer>
      </div>
    </div>
  )
}
