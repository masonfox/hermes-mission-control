// Small shared pieces: card naming, the focus/expand row, the snooze menu, the reply box.
import {
  Button,
  Codicon,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Textarea
} from '@hermes/plugin-sdk'
import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { hyphenSegments } from '../core/hyphen-words.ts'
import { SNOOZE_CHOICES, snoozeUntil } from '../core/snooze.ts'
import { tokenize } from '../core/text-chips.ts'
import { formatClock } from '../core/time.ts'
import { rowTreatment } from '../core/view-model.ts'
import { usePage } from './page-ctl.tsx'
import { ROWHEAD_ATTR } from './page-style.tsx'
import { PhoneIcon } from './sheet.tsx'
import { color, ps, s } from './styles.ts'

/** "Card title (t_id)": the id stays at the end, smaller and dimmer; the title wraps, never an ellipsis.
 * Phone Needs-you rows (design D4) pass `idPlacement="none"` (the id moves to the meta row); phone rows pass `keepHyphens`
 * (hyphenated words of up to 24 characters never split at the hyphen). The defaults render exactly as before. */
export function CardTitle(props: {
  title: string
  id: string | null
  weight?: number
  idPlacement?: 'inline' | 'none'
  keepHyphens?: boolean
}) {
  const style = props.weight === undefined ? s.title : { ...s.title, fontWeight: props.weight }
  const id = props.idPlacement === 'none' ? null : props.id
  return (
    <span style={style}>
      {props.keepHyphens === true
        ? hyphenSegments(props.title).map((seg, i) =>
            seg.keep ? (
              <span data-mc-nowrap="" key={i} style={s.noWrap}>
                {seg.text}
              </span>
            ) : (
              seg.text
            )
          )
        : props.title}
      {id === null ? null : (
        <>
          {' '}
          <span style={s.cardId}>({id})</span>
        </>
      )}
    </span>
  )
}

/**
 * A focusable row: head (always shown) and body (shown when expanded). Treatments come from rowTreatment(). There is
 * no leading chevron: the expand chevron sits at the right edge (always for In flight / Reports rows, only while
 * expanded for Needs-you rows, whose right edge holds the main action). `trail` holds right-aligned controls; their
 * clicks never toggle the row. `chevronTone="strong"` (phone In-flight rows): a larger chevron in the secondary
 * color; the default is unchanged.
 */
export function Row(props: {
  id: string
  head: ReactNode
  children?: ReactNode
  trail?: ReactNode
  chevron?: 'always' | 'expanded'
  chevronTone?: 'default' | 'strong'
  /** The row opens a dialog instead of expanding (report types): `aria-haspopup`, no `aria-expanded`, no body. */
  popup?: boolean
}) {
  const ctl = usePage()
  const expanded = props.popup === true ? false : ctl.isExpanded(props.id)
  const tr = rowTreatment({ focused: ctl.focusedId === props.id, keyboard: ctl.keyboard, expanded })
  const showChevron = (props.chevron ?? 'always') === 'always' || expanded
  return (
    <div data-mc-row="" style={{ ...s.row, ...tr.style }}>
      {/* biome-ignore lint/a11y/useSemanticElements: the row head holds its own links ("3 waiting on you"), and a <button> cannot contain buttons. */}
      <div
        {...(props.popup === true
          ? { 'aria-haspopup': 'dialog' as const, 'data-mc-popup': '' }
          : { 'aria-expanded': expanded })}
        onClick={() => ctl.activate(props.id)}
        onFocus={() => ctl.setFocused(props.id)}
        onKeyDown={e => {
          if (e.key === ' ' && e.target === e.currentTarget) {
            e.preventDefault()
            ctl.activate(props.id)
          }
        }}
        ref={el => ctl.registerRow(props.id, el)}
        role="button"
        {...{ [ROWHEAD_ATTR]: '' }}
        style={s.rowHead}
        tabIndex={0}
      >
        <div style={s.rowBody}>{props.head}</div>
        {props.trail === undefined ? null : (
          // biome-ignore lint/a11y/noStaticElementInteractions: stops clicks on the row's own buttons from toggling it.
          // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard activation of the inner buttons never reaches the row.
          <div onClick={e => e.stopPropagation()} style={s.rowTrail}>
            {props.trail}
          </div>
        )}
        {showChevron ? (
          props.chevronTone === 'strong' ? (
            <Codicon name="chevron-right" size={14} style={{ ...s.chevron(tr.chevron), color: color.secondary }} />
          ) : (
            <Codicon name="chevron-right" size={12} style={s.chevron(tr.chevron)} />
          )
        ) : null}
      </div>
      {expanded ? props.children : null}
    </div>
  )
}

/**
 * The content of a dropdown item. On a phone the row is at least 44 px tall (the host item's own padding adds to
 * that), so the whole row is a touch target; on desktop it renders as a plain span. The SDK item takes no style or
 * class, so the height comes from this child filling the item.
 */
export function MenuRow(props: { children: ReactNode }) {
  const ctl = usePage()
  return (
    <span
      style={
        ctl.narrow
          ? { display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 auto', minHeight: 44, minWidth: 0 }
          : { display: 'contents' }
      }
    >
      {props.children}
    </span>
  )
}

/** Snooze ▾ with Later today / Tomorrow / Next week (times shown in the page format). */
export function SnoozeMenu(props: { itemKey: string; phone?: boolean }) {
  const ctl = usePage()
  const open = ctl.snoozeOpen === props.itemKey
  const label = (c: string) =>
    c === 'later-today'
      ? ctl.t('actions.laterToday')
      : c === 'tomorrow'
        ? ctl.t('actions.tomorrow')
        : ctl.t('actions.nextWeek')
  return (
    <DropdownMenu onOpenChange={o => ctl.setSnoozeOpen(o ? props.itemKey : null)} open={open}>
      <DropdownMenuTrigger asChild>
        {props.phone === true ? (
          <Button size="sm" style={ps.secondaryBtn} variant="outline">
            <PhoneIcon name="clock" size={20} />
            <span>{ctl.t('actions.snooze')}</span>
            <PhoneIcon name="caret" size={18} />
          </Button>
        ) : (
          <Button size="sm" variant="ghost">
            {ctl.t('actions.snooze')}
            <Codicon name="chevron-down" size={12} />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {SNOOZE_CHOICES.map(c => (
          <DropdownMenuItem key={c} onSelect={() => ctl.snooze(props.itemKey, c)}>
            <MenuRow>
              <span>{label(c)}</span>
              <span style={{ marginLeft: 'auto', paddingLeft: 12, color: color.tertiary }}>
                {formatClock(snoozeUntil(c, ctl.now), ctl.now)}
              </span>
            </MenuRow>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The in-progress bar of a write that is out: "Keep both · sending…" and the resulting status, no Undo. */
export function PendingBar(props: { itemKey: string }) {
  const ctl = usePage()
  const sending = ctl.sending.get(props.itemKey)
  if (sending === undefined) return null
  const status = ctl.status.get(props.itemKey)
  return (
    <div style={s.pending}>
      <Codicon name="clock" size={12} />
      <span>{ctl.t('needsYou.sendingDecision', sending)}</span>
      {status === undefined || status === '' ? null : <span style={{ color: color.secondary }}>{status}</span>}
    </div>
  )
}

export function OpenThread(props: {
  sessionId: string | null
  profile: string | null
  fallbackPath?: string
  style?: CSSProperties
  /** The phone sheet's secondary action: an outlined 44 px button with an icon. */
  phone?: boolean
}) {
  const ctl = usePage()
  return (
    <Button
      onClick={() => ctl.openThread(props.sessionId, props.profile, props.fallbackPath)}
      size="sm"
      style={props.phone === true ? { ...ps.secondaryBtn, ...props.style } : props.style}
      variant={props.phone === true ? 'outline' : 'text'}
    >
      {props.phone === true ? <PhoneIcon name="thread" size={20} /> : null}
      <span>{ctl.t('actions.openThread')}</span>
    </Button>
  )
}

/**
 * A reply box that starts empty (placeholder only); the caller decides what Send does. It carries
 * `data-mc-field`, so the page's scoped style gives it a readable boundary and placeholder (design D4).
 */
export function ReplyBox(props: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  label?: string
  /** The accessible name when no visible `label` is shown. */
  ariaLabel?: string
  disabled?: boolean
  autoFocus?: boolean
  /** Phone sheet: the field grows with its text (about two rows up to 40% of the sheet, then it scrolls). */
  grow?: boolean
}) {
  // The field's height follows its content; measured on every value change (typed, or cleared by a send). The element
  // is remembered from its own focus / change events, so no DOM lookup is needed.
  const field = useRef<HTMLTextAreaElement | null>(null)
  const fit = (el: HTMLTextAreaElement | null | undefined) => {
    if (props.grow !== true || el === null || el === undefined || el.style === undefined) return
    field.current = el
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }
  useEffect(() => {
    fit(field.current)
  }, [props.value])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {props.label === undefined ? null : <span style={s.fieldLabel}>{props.label}</span>}
      <Textarea
        aria-label={props.label ?? props.ariaLabel ?? props.placeholder}
        autoFocus={props.autoFocus}
        data-mc-field=""
        disabled={props.disabled}
        onChange={e => {
          fit(e.currentTarget)
          props.onChange(e.target.value)
        }}
        onFocus={e => fit(e.currentTarget)}
        placeholder={props.placeholder}
        rows={props.grow === true ? 2 : 3}
        style={props.grow === true ? ps.field : s.textarea}
        value={props.value}
      />
    </div>
  )
}

/**
 * Text clamped to two lines with a "More" / "Less" control (needs-you-queue "Tamed item body"). The control shows
 * only when the text actually overflows two lines, measured after layout (scrollHeight > clientHeight).
 */
export function Clamp(props: { children: ReactNode; style?: CSSProperties }) {
  const ctl = usePage()
  const [open, setOpen] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = ref.current
    if (el === null || open) return
    const sh = (el as { scrollHeight?: number }).scrollHeight
    const ch = (el as { clientHeight?: number }).clientHeight
    setOverflows(typeof sh === 'number' && typeof ch === 'number' && sh > ch + 1)
  })
  return (
    <div style={props.style}>
      <div ref={ref} style={open ? s.clampOpen : s.clamp}>
        {props.children}
      </div>
      {overflows || open ? (
        <button
          aria-expanded={open}
          onClick={e => {
            e.stopPropagation()
            setOpen(o => !o)
          }}
          style={s.link}
          type="button"
        >
          {ctl.t(open ? 'actions.less' : 'actions.more')}
        </button>
      ) : null}
    </div>
  )
}

/**
 * Text with absolute paths and error codes shown as monospace chips (core/text-chips.ts). A chip is a button:
 * activating it (click, Enter or Space) copies its exact text and confirms with "Copied". The rest of the text is
 * shown as written.
 */
export function ChipText(props: { text: string }) {
  const ctl = usePage()
  return (
    <>
      {tokenize(props.text).map((tok, i) =>
        tok.kind === 'text' ? (
          <span key={i}>{tok.value}</span>
        ) : (
          <button
            aria-label={ctl.t('needsYou.copyChip', tok.value)}
            data-mc-chip={tok.kind}
            key={i}
            onClick={e => {
              e.stopPropagation()
              const el = e.currentTarget as HTMLElement | null
              ctl.copy(tok.value, () => selectText(el))
            }}
            style={s.chip}
            title={ctl.t('needsYou.copyChip', tok.value)}
            type="button"
          >
            {tok.value}
          </button>
        )
      )}
    </>
  )
}

/** Selects an element's text so Ctrl+C copies it (the fallback when the clipboard API is unavailable). */
function selectText(el: HTMLElement | null): void {
  if (el === null || typeof window === 'undefined' || typeof window.getSelection !== 'function') return
  const sel = window.getSelection()
  if (sel === null || typeof document.createRange !== 'function') return
  const range = document.createRange()
  range.selectNodeContents(el)
  sel.removeAllRanges()
  sel.addRange(range)
}
