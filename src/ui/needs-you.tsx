// Needs you (needs-you-queue): dense collapsed rows (type tag | bold title + dim id + meta line | right-aligned main
// action and ⋯), one expanded item at a time in two columns (question, context and reply left; the shaded
// "<bot> recommends" panel right). On a phone a row carries no actions at all (title, id, meta, chevron): it opens
// the sheet, which holds every action. Labels, variants, gating, status messages and row actions come from
// core/view-model.ts; every card write is sent at once through the page.
import {
  Button,
  Codicon,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@hermes/plugin-sdk'
import type { ReactNode } from 'react'
import { useState } from 'react'
import type { ApprovalItem, ClarifyItem, DecisionItem, FailedItem, ReviewItem } from '../core/classify.ts'
import type { ItemVM, SnoozedVM } from '../core/page-model.ts'
import type { ButtonTone, DecisionButton, ResumeKind } from '../core/view-model.ts'
import {
  answerNote,
  decisionButtons,
  decisionStatusText,
  decisionText,
  hasApproveWithNote,
  isBlockedCard,
  noteGating,
  recommendationDisplay,
  resumeStatusText,
  reviewButtons,
  reviewStatusText,
  rowMainAction,
  rowMenu,
  rowMeta,
  sendButtons
} from '../core/view-model.ts'
import { useMC } from './context.tsx'
import type { PageCtl } from './page-ctl.tsx'
import { usePage } from './page-ctl.tsx'
import { XPANEL_ATTR } from './page-style.tsx'
import { CardTitle, ChipText, Clamp, MenuRow, OpenThread, PendingBar, ReplyBox, Row, SnoozeMenu } from './parts.tsx'
import { PhoneIcon, PhoneSheet } from './sheet.tsx'
import { color, pillStyle, ps, s } from './styles.ts'

export function NeedsYouSection(props: {
  items: ItemVM[]
  empty: boolean
  gaps: string[]
  failedSessions: ReadonlyMap<string, string>
}) {
  const ctl = usePage()
  return (
    <>
      {props.gaps.map(g => (
        <div key={g} style={s.gap}>
          <Codicon name="debug-disconnect" size={12} />
          <span>{g}</span>
        </div>
      ))}
      {props.empty && props.gaps.length === 0 ? (
        <div style={s.empty}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: color.primary }}>
            <Codicon name="check" size={14} style={{ color: color.tertiary }} />
            <span>{ctl.t('needsYou.empty')}</span>
          </div>
          <div style={{ ...s.small, ...s.dim, marginTop: 2, paddingLeft: 22 }}>{ctl.t('needsYou.emptyDetail')}</div>
        </div>
      ) : null}
      {props.items.map(vm => (
        <ItemRow failedSession={props.failedSessions.get(vm.key) ?? null} key={vm.key} vm={vm} />
      ))}
    </>
  )
}

/** Snoozed items behind a toggle under the active list: title, source and when each resurfaces, with Unsnooze. */
export function SnoozedSection(props: { items: SnoozedVM[]; count: number; open: boolean; onToggle: () => void }) {
  const ctl = usePage()
  return (
    <div data-mc-snoozed="">
      <div data-mc-toggle="" style={{ padding: '6px 12px 8px' }}>
        <Button onClick={props.onToggle} size="sm" variant="text">
          {`${props.open ? ctl.t('actions.hideSnoozed') : ctl.t('actions.showSnoozed')} (${props.count})`}
        </Button>
      </div>
      {props.open ? (
        <>
          {props.items.length === 0 ? <div style={s.empty}>{ctl.t('needsYou.snoozedEmpty')}</div> : null}
          {props.items.map(vm => (
            <div
              data-mc-snoozed-row={vm.key}
              key={vm.key}
              style={{ ...s.row, display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={s.small}>
                  {vm.title.id === null ? vm.title.title : `${vm.title.title} · ${vm.title.id}`}
                </div>
                <div style={{ ...s.small, ...s.dim, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span data-mc-pill={vm.item.kind} style={pillStyle(vm.item.kind)}>
                    {vm.tag}
                  </span>
                  <span>{`${vm.botName} · ${ctl.t('needsYou.snoozedResurface', vm.untilText)}`}</span>
                </div>
              </div>
              <Button onClick={() => void ctl.stateOp({ op: 'unsnooze', key: vm.key })} size="sm" variant="ghost">
                {ctl.t('actions.unsnooze')}
              </Button>
            </div>
          ))}
        </>
      ) : null}
    </div>
  )
}

// ── Card writes, shared by the collapsed row and the expanded panel so both behave exactly the same ──

function isSending(ctl: PageCtl, key: string): boolean {
  return ctl.sending.has(key)
}

/** Sends a decision: `DECISION: <key> (<label>)` with the option's full text and any typed text as the note. The
 * option buttons, the collapsed row and the `a` shortcut all send through here, so their bodies are identical. */
export function sendDecision(
  ctl: PageCtl,
  vm: ItemVM,
  item: DecisionItem,
  b: DecisionButton,
  typed: string | null
): void {
  const note = answerNote(b, typed)
  const draft = ctl.draft(vm.key)
  ctl.send(
    vm.key,
    {
      kind: 'answer',
      cardId: item.card.id,
      draft,
      body: {
        event_id: item.card.event_id,
        decision: b.decision,
        ...(b.optionLabel === null ? {} : { label: b.optionLabel }),
        ...(note === null ? {} : { note })
      }
    },
    b.label,
    decisionStatusText(b.label, item.bot ?? ctl.t('needsYou.unassigned'), item.card.open_parents, ctl.t)
  )
  ctl.setDraft(vm.key, '')
}

/** Sends a review action with any typed text as the note (buttons, collapsed row and the `a` shortcut). */
export function sendReview(
  ctl: PageCtl,
  vm: ItemVM,
  item: ReviewItem,
  action: 'accept' | 'changes',
  label: string
): void {
  const note = noteGating(ctl.draft(vm.key), ctl.t).note
  ctl.send(
    vm.key,
    {
      kind: 'review',
      cardId: item.card.id,
      draft: ctl.draft(vm.key),
      body: { event_id: item.card.event_id, action, ...(note === null ? {} : { note }) }
    },
    label,
    reviewStatusText(label, action, item.bot ?? ctl.t('needsYou.unassigned'), ctl.t)
  )
  ctl.setDraft(vm.key, '')
}

/** Send & resume, Send note, or Resume without reply, with the resulting-status message. */
function sendResume(ctl: PageCtl, vm: ItemVM, item: DecisionItem, kind: ResumeKind): void {
  const text = kind === 'resume-only' ? null : noteGating(ctl.draft(vm.key), ctl.t).note
  if (kind !== 'resume-only' && text === null) return
  const bot = item.bot ?? ctl.t('needsYou.unassigned')
  const openParents = item.card.open_parents
  const message = resumeStatusText(kind, bot, openParents, ctl.t)
  const draft = kind === 'resume-only' ? undefined : ctl.draft(vm.key)
  const label =
    kind === 'note'
      ? ctl.t('actions.sendNote')
      : kind === 'resume'
        ? ctl.t('actions.sendResume')
        : ctl.t('actions.resumeWithoutReply')
  if (kind === 'note') {
    ctl.send(
      vm.key,
      { kind: 'note', cardId: item.card.id, draft, body: { event_id: item.card.event_id, text: text ?? '' } },
      label,
      message
    )
  } else {
    ctl.send(
      vm.key,
      {
        kind: 'resume',
        resume: kind,
        cardId: item.card.id,
        draft,
        bot,
        openParents,
        body: { event_id: item.card.event_id, ...(text === null ? {} : { text }) }
      },
      label,
      message
    )
  }
  if (kind !== 'resume-only') ctl.setDraft(vm.key, '')
}

// ── Collapsed row ──

/** The ⋯ menu (blocked cards only): "Resume without reply". */
function MoreMenu(props: { vm: ItemVM; item: DecisionItem }) {
  const ctl = usePage()
  const entries = rowMenu(props.item, ctl.t)
  if (entries.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={ctl.t('actions.moreActions')}
          disabled={isSending(ctl, props.vm.key)}
          size="sm"
          title={ctl.t('actions.moreActions')}
          variant="ghost"
        >
          <Codicon name="kebab-vertical" size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {entries.map(e => (
          <DropdownMenuItem key={e.id} onSelect={() => sendResume(ctl, props.vm, props.item, 'resume-only')}>
            <MenuRow>{e.label}</MenuRow>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The right-aligned main action of a collapsed row, plus ⋯ on blocked cards. Desktop only: a phone row has no
 * inline actions (they live in the sheet). */
function RowActions(props: { vm: ItemVM; failedSession: string | null; expanded: boolean }) {
  const ctl = usePage()
  const { actions } = useMC()
  const { vm } = props
  const item = vm.item
  const held = isSending(ctl, vm.key)
  const [busy, setBusy] = useState(false)
  const main = rowMainAction(item, ctl.t)
  const menu = item.kind === 'decision' && isBlockedCard(item) ? <MoreMenu item={item} vm={vm} /> : null
  // Expanded, the panel holds the main action; the row keeps only ⋯.
  if (props.expanded) return menu
  let control: ReactNode = null
  if (main.kind === 'decide' && item.kind === 'decision') {
    const b = main.button
    control = (
      <Button
        disabled={held}
        onClick={() => sendDecision(ctl, vm, item, b, noteGating(ctl.draft(vm.key), ctl.t).note)}
        size="sm"
        variant={b.variant}
      >
        {b.label}
      </Button>
    )
  } else if (main.kind === 'review' && item.kind === 'review') {
    const b = main.button
    control = (
      <Button disabled={held} onClick={() => sendReview(ctl, vm, item, b.id, b.label)} size="sm" variant={b.variant}>
        {b.label}
      </Button>
    )
  } else if (main.kind === 'reply') {
    control = (
      <Button disabled={held} onClick={() => ctl.openReply(vm.key)} size="sm" variant="outline">
        {main.label}
      </Button>
    )
  } else if (main.kind === 'approval' && item.kind === 'approval') {
    const respond = async (choice: 'once' | 'deny') => {
      setBusy(true)
      try {
        await actions.respondApproval(item.route ?? item.profile, item.sessionId, item.approval.request_id, choice)
      } catch {
        ctl.toast('error', ctl.t('needsYou.respondFailed'))
      } finally {
        setBusy(false)
        ctl.refresh('gateway')
      }
    }
    control = (
      <>
        <Button disabled={busy} onClick={() => void respond('once')} size="sm" variant="outline">
          {main.allow}
        </Button>
        <Button disabled={busy} onClick={() => void respond('deny')} size="sm" variant="outline">
          {main.deny}
        </Button>
      </>
    )
  } else if (main.kind === 'open-thread') {
    const thread =
      item.kind === 'failed'
        ? { sessionId: props.failedSession, profile: item.profile, fallbackPath: '/cron' }
        : item.kind === 'clarify'
          ? { sessionId: item.sessionId, profile: item.profile }
          : null
    if (thread !== null) {
      control = (
        <OpenThread
          profile={thread.profile}
          sessionId={thread.sessionId}
          {...(thread.fallbackPath === undefined ? {} : { fallbackPath: thread.fallbackPath })}
        />
      )
    }
  }
  return (
    <>
      {control}
      {menu}
    </>
  )
}

/** "Sent as a note · resume failed  [Retry resume]" after a resume whose unblock step failed. Shown only while the
 * card still shows the block event the failed resume was sent for. */
function FailureBar(props: { itemKey: string; eventId: number | null }) {
  const ctl = usePage()
  const f = ctl.failures.get(props.itemKey)
  if (f === undefined || isSending(ctl, props.itemKey) || f.retry.body.event_id !== props.eventId) return null
  return (
    <div style={{ ...s.pending, color: color.secondary }}>
      <Codicon name="warning" size={12} style={{ color: color.failure }} />
      <span>{f.message}</span>
      <Button
        onClick={e => {
          e.stopPropagation()
          ctl.retryResume(props.itemKey)
        }}
        size="sm"
        variant="outline"
      >
        {ctl.t('actions.retryResume')}
      </Button>
    </div>
  )
}

function ItemHead(props: { vm: ItemVM; failedSession: string | null; expanded: boolean }) {
  const ctl = usePage()
  const { vm } = props
  // Phone: the whole recommendation (not the 40-character clamp), and none at all once expanded, because the
  // recommends panel below then shows it (as the filled button) instead of a third copy.
  const meta = rowMeta(ctl.narrow ? { ...vm, rec: props.expanded ? null : vm.recFull } : vm, ctl.t)
  const tag = <span style={pillStyle(vm.item.kind)}>{vm.tag}</span>
  const wait = <span style={vm.aged ? { color: color.stale } : undefined}>{meta.wait}</span>
  const notes = (
    <>
      <PendingBar itemKey={vm.key} />
      <FailureBar eventId={vm.item.kind === 'decision' ? vm.item.card.event_id : null} itemKey={vm.key} />
    </>
  )
  if (ctl.narrow) {
    // Phone card (design D2): a header with the tag and bot on the left and the wait on the right (the one strong
    // element; amber when stale), the full-width title with no inline id and no split hyphenated words, a meta row
    // starting with the card id. No action row: the sheet holds every action. Expanded, the id returns inline after the title and
    // leaves the meta row.
    const id = props.expanded ? null : vm.title.id
    return (
      <div style={s.phoneCard}>
        <div style={s.phoneCardHead}>
          <span style={s.phoneCardWho}>
            <span style={pillStyle(vm.item.kind, true)}>{vm.tag}</span>
            <span style={s.phoneBot}>{meta.bot}</span>
          </span>
          <span style={vm.aged ? { ...s.phoneWait, color: color.stale } : s.phoneWait}>{meta.wait}</span>
        </div>
        <div style={s.phoneTitle}>
          <CardTitle
            id={vm.title.id}
            idPlacement={props.expanded ? 'inline' : 'none'}
            keepHyphens
            title={vm.title.title}
            weight={600}
          />
        </div>
        {id === null && meta.rest === null ? null : (
          <div style={s.metaLine}>
            {id === null ? null : <span style={s.cardId}>{id}</span>}
            {id !== null && meta.rest !== null ? <span style={s.faint}> · </span> : null}
            {meta.rest === null ? null : <span>{meta.rest}</span>}
          </div>
        )}
        {notes}
      </div>
    )
  }
  return (
    <div style={s.needsGrid}>
      <div>{tag}</div>
      <div style={{ minWidth: 0 }}>
        <CardTitle id={vm.title.id} title={vm.title.title} weight={600} />
        <div style={s.metaLine}>
          <span>{meta.bot}</span>
          <span style={s.faint}> · </span>
          {wait}
          {meta.rest === null ? null : (
            <>
              <span style={s.faint}> · </span>
              <span>{meta.rest}</span>
            </>
          )}
        </div>
        {notes}
      </div>
    </div>
  )
}

function ItemRow(props: { vm: ItemVM; failedSession: string | null }) {
  const ctl = usePage()
  const { vm } = props
  const expanded = ctl.isExpanded(vm.key)
  // Phone: the row opens the item's sheet (popup) instead of expanding in place; desktop is unchanged.
  if (ctl.narrow) {
    return (
      <Row
        chevron="always"
        head={<ItemHead expanded={false} failedSession={props.failedSession} vm={vm} />}
        id={vm.key}
        popup
      />
    )
  }
  return (
    <Row
      chevron="expanded"
      head={<ItemHead expanded={expanded} failedSession={props.failedSession} vm={vm} />}
      id={vm.key}
      trail={<RowActions expanded={expanded} failedSession={props.failedSession} vm={vm} />}
    >
      <ItemPanel failedSession={props.failedSession} vm={vm} />
    </Row>
  )
}

/** The per-type panel of an item: the one body shared by the desktop in-place expansion and the phone sheet. */
function ItemPanel(props: { vm: ItemVM; failedSession: string | null; part?: Part }) {
  const { vm } = props
  const item = vm.item
  const part = props.part ?? 'all'
  return (
    <>
      {item.kind === 'decision' ? <DecisionPanel item={item} part={part} vm={vm} /> : null}
      {item.kind === 'review' ? <ReviewPanel item={item} part={part} vm={vm} /> : null}
      {item.kind === 'approval' ? <ApprovalPanel item={item} part={part} vm={vm} /> : null}
      {item.kind === 'clarify' ? <ClarifyPanel item={item} part={part} vm={vm} /> : null}
      {item.kind === 'failed' ? <FailedPanel item={item} part={part} sessionId={props.failedSession} vm={vm} /> : null}
    </>
  )
}

/** Which half of a panel to render. Desktop renders `all` (the in-place expansion). The phone sheet renders `body`
 * (text and reply box, in the scrolling area) and `actions` (the pinned area): the same panel computes both from
 * the same state and sends, so no action code is duplicated. */
type Part = 'all' | 'body' | 'actions'

/** A full-width stacked button of the pinned area: 48 px at least, the label whole, filled when it is the primary
 * action and outlined otherwise; the recommended option carries a small marker. */
function PhoneChoice(props: {
  label: string
  title?: string
  variant: ButtonTone
  recommended?: boolean
  disabled: boolean
  onClick: () => void
}) {
  const ctl = usePage()
  const filled = props.variant === 'default'
  return (
    <div style={ps.choice}>
      {/* The marker is a badge on the button's top edge, outside the button, so the button's own text stays the label. */}
      {props.recommended === true ? <span style={ps.marker}>{ctl.t('sheet.recommended')}</span> : null}
      <Button
        disabled={props.disabled}
        onClick={props.onClick}
        size="sm"
        style={{ ...ps.primaryBtn, ...ps.optionBtn, ...(filled ? {} : ps.outline) }}
        title={props.title}
        variant={props.variant}
      >
        {props.label}
      </Button>
    </div>
  )
}

/** The pinned area's last group: Snooze and Open thread as two equal outlined 44 px buttons, then any extra row. */
function PhoneSecondary(props: {
  itemKey: string
  thread: { profile: string | null; sessionId: string | null; fallbackPath?: string }
  extra?: ReactNode
}) {
  const { thread } = props
  return (
    <div style={ps.group}>
      <div style={ps.pair}>
        <SnoozeMenu itemKey={props.itemKey} phone />
        <OpenThread
          phone
          profile={thread.profile}
          sessionId={thread.sessionId}
          {...(thread.fallbackPath === undefined ? {} : { fallbackPath: thread.fallbackPath })}
        />
      </div>
      {props.extra}
    </div>
  )
}

/** The blocked decision's "Resume without reply": a visible tertiary 44 px button (the desktop row keeps its ⋯ menu). */
function ResumeWithoutReply(props: { vm: ItemVM; item: DecisionItem }) {
  const ctl = usePage()
  const entries = rowMenu(props.item, ctl.t)
  if (entries.length === 0) return null
  return (
    <>
      {entries.map(e => (
        <Button
          disabled={isSending(ctl, props.vm.key)}
          key={e.id}
          onClick={() => sendResume(ctl, props.vm, props.item, 'resume-only')}
          size="sm"
          style={{ ...ps.secondaryBtn, border: '1px solid transparent', color: color.secondary }}
          variant="ghost"
        >
          <PhoneIcon name="resume" size={18} />
          <span>{e.label}</span>
        </Button>
      ))}
    </>
  )
}

/**
 * The phone sheet of a Needs-you item: header (tag, bot, wait, title) and the same panels the desktop expansion
 * shows (question, context, recommends panel, reply box, actions with their gating and status messages, Snooze).
 * Nothing is re-implemented: every action goes through the page's `send` like the in-place panel.
 */
export function NeedsYouSheet(props: {
  items: ItemVM[]
  shown: { key: string; index: number }
  failedSessions: ReadonlyMap<string, string>
  onStep: (delta: -1 | 1) => void
  onClose: (viaKeyboard: boolean) => void
}) {
  const ctl = usePage()
  const vm = props.items[props.shown.index]
  if (vm === undefined) return null
  const bot = vm.botName
  return (
    <PhoneSheet
      contentKey={vm.key}
      head={
        <div style={s.phoneCard}>
          <div style={s.phoneCardHead}>
            <span style={s.phoneCardWho}>
              <span style={pillStyle(vm.item.kind, true)}>{vm.tag}</span>
              <span style={s.phoneBot}>{bot}</span>
            </span>
            <span style={vm.aged ? { ...s.phoneWait, color: color.stale } : s.phoneWait}>{vm.wait}</span>
          </div>
          <div style={s.phoneTitle}>
            <CardTitle id={vm.title.id} keepHyphens title={vm.title.title} weight={600} />
          </div>
          <PendingBar itemKey={vm.key} />
          <FailureBar eventId={vm.item.kind === 'decision' ? vm.item.card.event_id : null} itemKey={vm.key} />
        </div>
      }
      label={ctl.t('sheet.needsYouLabel', bot)}
      onClose={props.onClose}
      actions={<ItemPanel failedSession={props.failedSessions.get(vm.key) ?? null} part="actions" vm={vm} />}
      onStep={props.onStep}
      position={{ index: props.shown.index, total: props.items.length }}
    >
      <ItemPanel failedSession={props.failedSessions.get(vm.key) ?? null} part="body" vm={vm} />
    </PhoneSheet>
  )
}

// ── Expanded item ──

/** Desktop: question/context/reply left, shaded "<bot> recommends" panel right. Phone: recommendation first. */
function TwoColumn(props: { left: ReactNode; right: ReactNode | null }) {
  const ctl = usePage()
  return (
    <div {...(ctl.narrow ? { [XPANEL_ATTR]: '' } : {})} style={s.expanded(ctl.narrow)}>
      {ctl.narrow && props.right !== null ? (
        <div data-mc-rec="" style={s.recPanel(true)}>
          {props.right}
        </div>
      ) : null}
      <div style={s.col}>{props.left}</div>
      {!ctl.narrow && props.right !== null ? (
        <div data-mc-rec="" style={s.recPanel(false)}>
          {props.right}
        </div>
      ) : null}
    </div>
  )
}

/** WHY / detail / error text: clamped to two lines with More, paths and error codes as copyable chips. */
function Body(props: { label?: string; text: string }) {
  const ctl = usePage()
  const content = (
    <>
      {props.label === undefined ? null : <span style={{ color: color.tertiary }}>{props.label}: </span>}
      <ChipText text={props.text} />
    </>
  )
  // The phone sheet has the room: the whole body, no two-line clamp (the list rows keep theirs).
  return ctl.narrow ? (
    <div data-mc-body-full="" style={s.fullBody}>
      {content}
    </div>
  ) : (
    <Clamp>{content}</Clamp>
  )
}

function RecommendsPanel(props: {
  head: string
  recommendation: string | null
  rationale: string | null
  children: ReactNode
}) {
  return (
    <>
      <div style={s.recHead}>{props.head}</div>
      {props.recommendation === null ? null : <Clamp style={s.recText}>{props.recommendation}</Clamp>}
      {props.rationale === null ? null : (
        <Clamp style={s.small}>
          <ChipText text={props.rationale} />
        </Clamp>
      )}
      {props.children}
    </>
  )
}

function DecisionPanel(props: { item: DecisionItem; vm: ItemVM; part: Part }) {
  const ctl = usePage()
  const { item, vm } = props
  const ask = item.ask
  const text = ctl.draft(vm.key)
  const setText = (v: string) => ctl.setDraft(vm.key, v)
  const gate = noteGating(text, ctl.t)
  const buttons = decisionButtons(ask, ctl.t)
  const held = isSending(ctl, vm.key)
  const bot = item.bot ?? ctl.t('needsYou.unassigned')
  const blocked = isBlockedCard(item)
  const send = sendButtons(text, buttons.length > 0, ctl.t)
  const recommended = buttons.find(b => b.recommended) ?? null
  const body = decisionText(ask)

  if (props.part !== 'all') {
    const approveWithNote = () => {
      const yes = buttons.find(b => b.decision === 'yes')
      if (yes === undefined) return
      ctl.send(
        vm.key,
        {
          kind: 'answer',
          cardId: item.card.id,
          draft: text,
          body: { event_id: item.card.event_id, decision: 'yes', ...(gate.note === null ? {} : { note: gate.note }) }
        },
        ctl.t('actions.approveWithNote'),
        decisionStatusText(ctl.t('actions.approveWithNote'), bot, item.card.open_parents, ctl.t)
      )
      setText('')
    }
    if (props.part === 'body') {
      return (
        <>
          <div style={ps.text}>
            {buttons.length > 0 && (ask.recommendationNote != null || ask.recommendationUnclear) ? (
              <div data-mc-rec="" style={s.recPanel(true)}>
                <div style={s.recHead}>
                  {ask.recommendationUnclear
                    ? ctl.t('needsYou.recommendationUnclear')
                    : ctl.t('needsYou.recommends', bot)}
                </div>
                {ask.recommendationNote == null ? null : (
                  <div style={{ ...s.small, ...s.fullBody }}>
                    <ChipText text={ask.recommendationNote} />
                  </div>
                )}
              </div>
            ) : null}
            {body.question === null ? null : <div style={s.question}>{body.question}</div>}
            {ask.lettered && ask.kind === 'either-or' ? (
              <ol aria-label={ctl.t('needsYou.optionsHeading')} style={s.optionList}>
                {ask.options.map(o => (
                  <li key={o.key} style={s.optionItem}>
                    <span style={s.optionKey}>({o.key.toUpperCase()})</span>
                    <span>{o.text ?? o.label}</span>
                  </li>
                ))}
              </ol>
            ) : null}
            {ask.why === null ? null : <Body label={ctl.t('needsYou.why')} text={ask.why} />}
            {body.detail === null ? null : <Body text={body.detail} />}
            {item.card.reason === null ? <div style={s.dim}>{ctl.t('needsYou.noReason')}</div> : null}
          </div>
          <ReplyBox
            autoFocus={ctl.replyFocus === vm.key}
            disabled={held}
            grow
            label={ctl.t('needsYou.replyLabel')}
            onChange={setText}
            placeholder={ctl.t('needsYou.replyPlaceholder', bot)}
            value={text}
          />
        </>
      )
    }
    return (
      <>
        {buttons.length > 0 ? (
          <div style={ps.group}>
            {buttons.map(b => (
              <PhoneChoice
                disabled={held}
                key={b.id}
                label={b.optionText ?? b.fullLabel}
                onClick={() => sendDecision(ctl, vm, item, b, gate.note)}
                recommended={b.recommended}
                title={b.optionText ?? b.fullLabel}
                variant={b.variant}
              />
            ))}
            {hasApproveWithNote(ask) ? (
              <>
                <PhoneChoice
                  disabled={!gate.approveWithNote || held}
                  label={ctl.t('actions.approveWithNote')}
                  onClick={approveWithNote}
                  variant="outline"
                />
                {gate.helper === null ? null : <span style={ps.caption}>{gate.helper}</span>}
              </>
            ) : null}
          </div>
        ) : null}
        {blocked ? (
          <div style={ps.group}>
            <div style={ps.pair}>
              <PhoneChoice
                disabled={send.resume.disabled || held}
                label={send.resume.label}
                onClick={() => sendResume(ctl, vm, item, 'resume')}
                variant={send.resume.variant}
              />
              <PhoneChoice
                disabled={send.note.disabled || held}
                label={send.note.label}
                onClick={() => sendResume(ctl, vm, item, 'note')}
                variant={send.note.variant}
              />
            </div>
            {send.helper === null ? null : <span style={ps.caption}>{send.helper}</span>}
          </div>
        ) : null}
        <PhoneSecondary
          extra={blocked ? <ResumeWithoutReply item={item} vm={vm} /> : null}
          itemKey={vm.key}
          thread={{ profile: item.bot, sessionId: item.card.session_id }}
        />
      </>
    )
  }

  const left = (
    <>
      {body.question === null ? null : <div style={s.question}>{body.question}</div>}
      {ask.lettered && ask.kind === 'either-or' ? (
        <ol aria-label={ctl.t('needsYou.optionsHeading')} style={s.optionList}>
          {ask.options.map(o => (
            <li key={o.key} style={s.optionItem}>
              <span style={s.optionKey}>({o.key.toUpperCase()})</span>
              <span>{o.text ?? o.label}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {ask.why === null ? null : <Body label={ctl.t('needsYou.why')} text={ask.why} />}
      {body.detail === null ? null : <Body text={body.detail} />}
      {item.card.reason === null ? <div style={s.dim}>{ctl.t('needsYou.noReason')}</div> : null}
      <ReplyBox
        autoFocus={ctl.replyFocus === vm.key}
        disabled={held}
        label={ctl.t('needsYou.replyLabel')}
        onChange={setText}
        placeholder={ctl.t('needsYou.replyPlaceholder', bot)}
        value={text}
      />
      <div style={s.actions}>
        {blocked ? (
          <>
            <Button
              disabled={send.resume.disabled || held}
              onClick={() => sendResume(ctl, vm, item, 'resume')}
              size="sm"
              variant={send.resume.variant}
            >
              {send.resume.label}
            </Button>
            <Button
              disabled={send.note.disabled || held}
              onClick={() => sendResume(ctl, vm, item, 'note')}
              size="sm"
              variant={send.note.variant}
            >
              {send.note.label}
            </Button>
            {send.helper === null ? null : <span style={s.helper}>{send.helper}</span>}
            {ctl.narrow ? <MoreMenu item={item} vm={vm} /> : null}
          </>
        ) : null}
        {buttons.length === 0 ? <SnoozeMenu itemKey={vm.key} /> : null}
        <OpenThread profile={item.bot} sessionId={item.card.session_id} />
      </div>
    </>
  )

  // Fallback item (no recommendation, no decision buttons): one column.
  if (buttons.length === 0) {
    return <TwoColumn left={left} right={null} />
  }

  const right = (
    <RecommendsPanel
      head={ask.recommendationUnclear ? ctl.t('needsYou.recommendationUnclear') : ctl.t('needsYou.recommends', bot)}
      rationale={ask.recommendationNote ?? null}
      recommendation={recommended === null || ctl.narrow ? null : recommendationDisplay(recommended.fullLabel)}
    >
      <div style={s.stack}>
        {buttons.map(b => (
          <Button
            disabled={held}
            key={b.id}
            onClick={() => sendDecision(ctl, vm, item, b, gate.note)}
            size="sm"
            style={s.optionBtn}
            title={b.fullLabel}
            variant={b.variant}
          >
            {ctl.narrow ? b.fullLabel : b.label}
          </Button>
        ))}
        {hasApproveWithNote(ask) ? (
          <Button
            disabled={!gate.approveWithNote || held}
            onClick={() => {
              const yes = buttons.find(b => b.decision === 'yes')
              if (yes !== undefined) {
                ctl.send(
                  vm.key,
                  {
                    kind: 'answer',
                    cardId: item.card.id,
                    draft: text,
                    body: {
                      event_id: item.card.event_id,
                      decision: 'yes',
                      ...(gate.note === null ? {} : { note: gate.note })
                    }
                  },
                  ctl.t('actions.approveWithNote'),
                  decisionStatusText(ctl.t('actions.approveWithNote'), bot, item.card.open_parents, ctl.t)
                )
                setText('')
              }
            }}
            size="sm"
            variant="outline"
          >
            {ctl.t('actions.approveWithNote')}
          </Button>
        ) : null}
        {hasApproveWithNote(ask) && gate.helper !== null ? <span style={s.helper}>{gate.helper}</span> : null}
        <SnoozeMenu itemKey={vm.key} />
      </div>
    </RecommendsPanel>
  )
  return <TwoColumn left={left} right={right} />
}

function ReviewPanel(props: { item: ReviewItem; vm: ItemVM; part: Part }) {
  const ctl = usePage()
  const { item, vm } = props
  const text = ctl.draft(vm.key)
  const setText = (v: string) => ctl.setDraft(vm.key, v)
  const held = isSending(ctl, vm.key)
  const bot = item.bot ?? ctl.t('needsYou.unassigned')
  const buttons = reviewButtons(item.recommendation, ctl.t)
  if (props.part === 'body') {
    return (
      <>
        {item.summary === '' ? null : (
          <div style={ps.text}>
            <Body text={item.summary} />
          </div>
        )}
        <ReplyBox
          autoFocus={ctl.replyFocus === vm.key}
          disabled={held}
          grow
          label={ctl.t('needsYou.replyLabel')}
          onChange={setText}
          placeholder={ctl.t('needsYou.replyPlaceholder', bot)}
          value={text}
        />
      </>
    )
  }
  if (props.part === 'actions') {
    return (
      <>
        <div style={ps.group}>
          {buttons.map(b => (
            <PhoneChoice
              disabled={held}
              key={b.id}
              label={b.label}
              onClick={() => sendReview(ctl, vm, item, b.id, b.label)}
              recommended={b.recommended}
              variant={b.variant}
            />
          ))}
        </div>
        <PhoneSecondary itemKey={vm.key} thread={{ profile: item.bot, sessionId: item.card.session_id }} />
      </>
    )
  }
  const left = (
    <>
      {item.summary === '' ? null : <Body text={item.summary} />}
      <ReplyBox
        autoFocus={ctl.replyFocus === vm.key}
        disabled={held}
        label={ctl.t('needsYou.replyLabel')}
        onChange={setText}
        placeholder={ctl.t('needsYou.replyPlaceholder', bot)}
        value={text}
      />
      <div style={s.actions}>
        <OpenThread profile={item.bot} sessionId={item.card.session_id} />
      </div>
    </>
  )
  const right = (
    <RecommendsPanel
      head={ctl.t('needsYou.recommends', bot)}
      rationale={null}
      recommendation={ctl.narrow ? null : (buttons.find(b => b.recommended)?.label ?? null)}
    >
      <div style={s.stack}>
        {buttons.map(b => (
          <Button
            disabled={held}
            key={b.id}
            onClick={() => sendReview(ctl, vm, item, b.id, b.label)}
            size="sm"
            style={s.optionBtn}
            variant={b.variant}
          >
            {b.label}
          </Button>
        ))}
        <SnoozeMenu itemKey={vm.key} />
      </div>
    </RecommendsPanel>
  )
  return <TwoColumn left={left} right={right} />
}

function ApprovalPanel(props: { item: ApprovalItem; vm: ItemVM; part: Part }) {
  const ctl = usePage()
  const { actions } = useMC()
  const { item } = props
  const [busy, setBusy] = useState(false)
  const respond = async (choice: 'once' | 'deny') => {
    setBusy(true)
    try {
      await actions.respondApproval(item.route ?? item.profile, item.sessionId, item.approval.request_id, choice)
      ctl.refresh('gateway')
    } catch {
      ctl.toast('error', ctl.t('needsYou.respondFailed'))
      ctl.refresh('gateway')
    } finally {
      setBusy(false)
    }
  }
  if (props.part === 'body') {
    return (
      <div style={ps.text}>
        {item.approval.description === '' ? null : <div style={s.text}>{item.approval.description}</div>}
        {item.approval.command === '' ? null : <pre style={s.code}>{item.approval.command}</pre>}
      </div>
    )
  }
  if (props.part === 'actions') {
    return (
      <>
        <div style={ps.pair}>
          <PhoneChoice
            disabled={busy}
            label={ctl.t('actions.allow')}
            onClick={() => void respond('once')}
            variant="default"
          />
          <PhoneChoice
            disabled={busy}
            label={ctl.t('actions.deny')}
            onClick={() => void respond('deny')}
            variant="outline"
          />
        </div>
        <PhoneSecondary itemKey={props.vm.key} thread={{ profile: item.profile, sessionId: item.sessionId }} />
      </>
    )
  }
  return (
    <TwoColumn
      left={
        <>
          {item.approval.description === '' ? null : <div style={s.text}>{item.approval.description}</div>}
          {item.approval.command === '' ? null : <pre style={s.code}>{item.approval.command}</pre>}
          <div style={s.actions}>
            <Button disabled={busy} onClick={() => void respond('once')} size="sm" variant="outline">
              {ctl.t('actions.allow')}
            </Button>
            <Button disabled={busy} onClick={() => void respond('deny')} size="sm" variant="outline">
              {ctl.t('actions.deny')}
            </Button>
            <SnoozeMenu itemKey={props.vm.key} />
            <OpenThread profile={item.profile} sessionId={item.sessionId} />
          </div>
        </>
      }
      right={null}
    />
  )
}

function ClarifyPanel(props: { item: ClarifyItem; vm: ItemVM; part: Part }) {
  const { item } = props
  if (props.part === 'body') {
    return item.question === null || item.question === '' ? null : (
      <div style={ps.text}>
        <div style={s.text}>{item.question}</div>
      </div>
    )
  }
  if (props.part === 'actions') {
    return <PhoneSecondary itemKey={props.vm.key} thread={{ profile: item.profile, sessionId: item.sessionId }} />
  }
  return (
    <TwoColumn
      left={
        <>
          {item.question === null || item.question === '' ? null : <div style={s.text}>{item.question}</div>}
          <div style={s.actions}>
            <OpenThread profile={item.profile} sessionId={item.sessionId} />
            <SnoozeMenu itemKey={props.vm.key} />
          </div>
        </>
      }
      right={null}
    />
  )
}

function FailedPanel(props: { item: FailedItem; vm: ItemVM; sessionId: string | null; part: Part }) {
  const ctl = usePage()
  const { item } = props
  const error = item.job.last_delivery_error ?? item.job.last_error
  if (props.part === 'body') {
    return error === null || error === '' ? null : (
      <div style={ps.text}>
        <Body label={ctl.t('needsYou.lastError')} text={error} />
      </div>
    )
  }
  if (props.part === 'actions') {
    return (
      <PhoneSecondary
        itemKey={props.vm.key}
        thread={{ profile: item.profile, sessionId: props.sessionId, fallbackPath: '/cron' }}
      />
    )
  }
  return (
    <TwoColumn
      left={
        <>
          {error === null || error === '' ? null : <Body label={ctl.t('needsYou.lastError')} text={error} />}
          <div style={s.actions}>
            <OpenThread fallbackPath="/cron" profile={item.profile} sessionId={props.sessionId} />
            <SnoozeMenu itemKey={props.vm.key} />
          </div>
        </>
      }
      right={null}
    />
  )
}
