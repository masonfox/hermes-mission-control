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
import type { ReactNode } from 'react'
import { SNOOZE_CHOICES, snoozeUntil } from '../core/snooze.ts'
import { formatClock } from '../core/time.ts'
import { rowTreatment } from '../core/view-model.ts'
import { usePage } from './page-ctl.tsx'
import { color, s } from './styles.ts'

/** "Card title (t_id)": the id stays at the end, smaller and dimmer; the title wraps, never an ellipsis. */
export function CardTitle(props: { title: string; id: string | null; weight?: number }) {
  const style = props.weight === undefined ? s.title : { ...s.title, fontWeight: props.weight }
  return (
    <span style={style}>
      {props.title}
      {props.id === null ? null : (
        <>
          {' '}
          <span style={s.cardId}>({props.id})</span>
        </>
      )}
    </span>
  )
}

/** A focusable row: head (always shown) and body (shown when expanded). Treatments come from rowTreatment(). */
export function Row(props: { id: string; head: ReactNode; children?: ReactNode; lead?: ReactNode }) {
  const ctl = usePage()
  const expanded = ctl.isExpanded(props.id)
  const tr = rowTreatment({ focused: ctl.focusedId === props.id, keyboard: ctl.keyboard, expanded })
  return (
    <div style={{ ...s.row, ...tr.style }}>
      {/* biome-ignore lint/a11y/useSemanticElements: the row head holds its own links ("3 waiting on you"), and a <button> cannot contain buttons. */}
      <div
        aria-expanded={expanded}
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
        style={s.rowHead}
        tabIndex={0}
      >
        <Codicon name="chevron-right" size={14} style={s.chevron(tr.chevron)} />
        {props.lead}
        <div style={s.rowBody}>{props.head}</div>
      </div>
      {expanded ? props.children : null}
    </div>
  )
}

/** Snooze ▾ with Later today / Tomorrow / Next week (times shown in the page format). */
export function SnoozeMenu(props: { itemKey: string }) {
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
        <Button size="sm" variant="ghost">
          {ctl.t('actions.snooze')}
          <Codicon name="chevron-down" size={12} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {SNOOZE_CHOICES.map(c => (
          <DropdownMenuItem key={c} onSelect={() => ctl.snooze(props.itemKey, c)}>
            <span>{label(c)}</span>
            <span style={{ marginLeft: 'auto', paddingLeft: 12, color: color.tertiary }}>
              {formatClock(snoozeUntil(c, ctl.now), ctl.now)}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The pending note for a held decision: "Keep both · sending in 10 seconds  [Undo]". */
export function PendingBar(props: { itemKey: string }) {
  const ctl = usePage()
  const label = ctl.pending.get(props.itemKey)
  const sending = ctl.sending.get(props.itemKey)
  if (label === undefined && sending !== undefined) {
    return (
      <div style={s.pending}>
        <Codicon name="clock" size={12} />
        <span>{ctl.t('needsYou.sendingDecision', sending)}</span>
      </div>
    )
  }
  if (label === undefined) return null
  return (
    <div style={s.pending}>
      <Codicon name="clock" size={12} />
      <span>{ctl.t('needsYou.pendingDecision', label)}</span>
      <Button
        onClick={e => {
          e.stopPropagation()
          ctl.undo(props.itemKey)
        }}
        size="sm"
        variant="outline"
      >
        {ctl.t('actions.undo')}
      </Button>
    </div>
  )
}

export function OpenThread(props: { sessionId: string | null; profile: string | null; fallbackPath?: string }) {
  const ctl = usePage()
  return (
    <Button onClick={() => ctl.openThread(props.sessionId, props.profile, props.fallbackPath)} size="sm" variant="text">
      {ctl.t('actions.openThread')}
    </Button>
  )
}

/** A reply box that starts empty (placeholder only); the caller decides what Send does and when it shows. */
export function ReplyBox(props: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  label?: string
  disabled?: boolean
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {props.label === undefined ? null : <span style={{ ...s.small, color: color.secondary }}>{props.label}</span>}
      <Textarea
        aria-label={props.label ?? props.placeholder}
        disabled={props.disabled}
        onChange={e => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        rows={3}
        style={s.textarea}
        value={props.value}
      />
    </div>
  )
}
