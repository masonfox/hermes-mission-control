// Needs you (needs-you-queue): one row per item with its tag, title, bot, wait and ask; expanding shows the
// decision panel. Labels, variants and gating come from core/view-model.ts.
import { Button, Codicon } from '@hermes/plugin-sdk'
import type { ReactNode } from 'react'
import { useState } from 'react'
import type { ApprovalItem, ClarifyItem, DecisionItem, FailedItem, ReviewItem } from '../core/classify.ts'
import type { ItemVM } from '../core/page-model.ts'
import { decisionButtons, hasApproveWithNote, noteGating, reviewButtons } from '../core/view-model.ts'
import { isConflict } from '../data/host.ts'
import { useMC } from './context.tsx'
import { usePage } from './page-ctl.tsx'
import { CardTitle, OpenThread, PendingBar, ReplyBox, Row, SnoozeMenu } from './parts.tsx'
import { color, s } from './styles.ts'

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

function ItemHead(props: { vm: ItemVM }) {
  const { vm } = props
  return (
    <>
      <CardTitle id={vm.title.id} title={vm.title.title} />
      <div style={s.meta}>
        <span style={s.tag}>{vm.tag}</span>
        <span>{vm.botName}</span>
        <span style={vm.stale ? { color: color.stale } : undefined}>{vm.wait}</span>
      </div>
      {vm.line === null ? null : <div style={s.line}>{vm.line}</div>}
      <PendingBar itemKey={vm.key} />
    </>
  )
}

function ItemRow(props: { vm: ItemVM; failedSession: string | null }) {
  const { vm } = props
  const item = vm.item
  return (
    <Row head={<ItemHead vm={vm} />} id={vm.key}>
      {item.kind === 'decision' ? <DecisionPanel item={item} vm={vm} /> : null}
      {item.kind === 'review' ? <ReviewPanel item={item} vm={vm} /> : null}
      {item.kind === 'approval' ? <ApprovalPanel item={item} vm={vm} /> : null}
      {item.kind === 'clarify' ? <ClarifyPanel item={item} vm={vm} /> : null}
      {item.kind === 'failed' ? <FailedPanel item={item} sessionId={props.failedSession} vm={vm} /> : null}
    </Row>
  )
}

/** Desktop: question/context/reply left, shaded "<Bot> recommends" panel right. Phone: recommendation first. */
function TwoColumn(props: { left: ReactNode; right: ReactNode | null }) {
  const ctl = usePage()
  return (
    <div style={s.expanded(ctl.narrow)}>
      {ctl.narrow && props.right !== null ? <div style={s.recPanel(true)}>{props.right}</div> : null}
      <div style={s.col}>{props.left}</div>
      {!ctl.narrow && props.right !== null ? <div style={s.recPanel(false)}>{props.right}</div> : null}
    </div>
  )
}

function DecisionPanel(props: { item: DecisionItem; vm: ItemVM }) {
  const ctl = usePage()
  const { actions } = useMC()
  const { item, vm } = props
  const ask = item.ask
  const text = ctl.draft(vm.key)
  const setText = (v: string) => ctl.setDraft(vm.key, v)
  const [busy, setBusy] = useState(false)
  const gate = noteGating(text, ctl.t)
  const buttons = decisionButtons(ask, ctl.t)
  const held = ctl.pending.has(vm.key) || ctl.sending.has(vm.key)
  const bot = item.bot ?? ctl.t('needsYou.unassigned')
  const recOption =
    ask.kind === 'either-or' ? ask.options.find(o => o.key === ask.recommendation)?.label : ask.recommendation

  const decide = (decision: string, label: string | null, display: string, note: string | null) => {
    ctl.hold(
      vm.key,
      {
        kind: 'answer',
        cardId: item.card.id,
        body: {
          event_id: item.card.event_id,
          decision,
          ...(label === null ? {} : { label }),
          ...(note === null ? {} : { note })
        }
      },
      display
    )
    setText('')
  }

  const sendReply = async () => {
    if (gate.note === null) return
    setBusy(true)
    try {
      await actions.replyCard(item.card.id, { event_id: item.card.event_id, text: gate.note })
      setText('')
      ctl.toast('success', ctl.t('needsYou.replyAdded'))
      ctl.refresh('summary')
    } catch (e) {
      ctl.toast('error', isConflict(e) ? ctl.t('needsYou.staleChanged') : ctl.t('needsYou.sendFailed'))
      ctl.refresh('summary')
    } finally {
      setBusy(false)
    }
  }

  const left = (
    <>
      {ask.why === null ? null : (
        <div style={s.text}>
          <span style={{ color: color.tertiary }}>{ctl.t('needsYou.why')}: </span>
          {ask.why}
        </div>
      )}
      {ask.detail === '' || ask.detail === ask.question ? null : <div style={s.text}>{ask.detail}</div>}
      {item.card.reason === null ? <div style={s.dim}>{ctl.t('needsYou.noReason')}</div> : null}
      <ReplyBox onChange={setText} placeholder={ctl.t('needsYou.replyPlaceholder', bot)} value={text} />
      <div style={s.actions}>
        {hasApproveWithNote(ask) ? (
          <>
            <Button
              disabled={!gate.approveWithNote || held}
              onClick={() => decide('yes', null, ctl.t('actions.approveWithNote'), gate.note)}
              size="sm"
              variant="outline"
            >
              {ctl.t('actions.approveWithNote')}
            </Button>
            {gate.helper === null ? null : <span style={s.helper}>{gate.helper}</span>}
          </>
        ) : null}
        {gate.showSend ? (
          <Button disabled={busy} onClick={() => void sendReply()} size="sm" variant="secondary">
            {ctl.t('actions.send')}
          </Button>
        ) : null}
        <OpenThread profile={item.bot} sessionId={item.card.session_id} />
      </div>
    </>
  )

  if (buttons.length === 0) {
    return (
      <TwoColumn
        left={
          <>
            {left}
            <div style={s.actions}>
              <SnoozeMenu itemKey={vm.key} />
            </div>
          </>
        }
        right={null}
      />
    )
  }

  const right = (
    <>
      <div style={s.recHead}>
        {ask.recommendationUnclear
          ? ctl.t('needsYou.recommendationUnclear')
          : recOption === null || recOption === undefined
            ? vm.botName
            : `${ctl.t('needsYou.recommends', vm.botName)}: ${recOption}`}
      </div>
      <div style={s.actions}>
        {buttons.map(b => (
          <Button
            disabled={held}
            key={b.id}
            onClick={() => decide(b.decision, b.optionLabel, b.label, gate.note)}
            size="sm"
            variant={b.variant}
          >
            {b.label}
          </Button>
        ))}
      </div>
      <div style={s.actions}>
        <SnoozeMenu itemKey={vm.key} />
      </div>
      <div style={s.helper}>{ctl.t('needsYou.undoNote')}</div>
    </>
  )
  return <TwoColumn left={left} right={right} />
}

function ReviewPanel(props: { item: ReviewItem; vm: ItemVM }) {
  const ctl = usePage()
  const { item, vm } = props
  const text = ctl.draft(vm.key)
  const setText = (v: string) => ctl.setDraft(vm.key, v)
  const gate = noteGating(text, ctl.t)
  const held = ctl.pending.has(vm.key) || ctl.sending.has(vm.key)
  const bot = item.bot ?? ctl.t('needsYou.unassigned')
  const act = (action: 'accept' | 'changes', label: string) => {
    ctl.hold(
      vm.key,
      {
        kind: 'review',
        cardId: item.card.id,
        body: { event_id: item.card.event_id, action, ...(gate.note === null ? {} : { note: gate.note }) }
      },
      label
    )
    setText('')
  }
  const left = (
    <>
      {item.summary === '' ? null : <div style={s.text}>{item.summary}</div>}
      <ReplyBox onChange={setText} placeholder={ctl.t('needsYou.replyPlaceholder', bot)} value={text} />
      <div style={s.actions}>
        <OpenThread profile={item.bot} sessionId={item.card.session_id} />
      </div>
    </>
  )
  const right = (
    <>
      <div style={s.recHead}>
        {item.recommendation === null
          ? vm.botName
          : `${ctl.t('needsYou.recommends', vm.botName)}: ${ctl.t(
              item.recommendation === 'accept' ? 'actions.accept' : 'actions.requestChanges'
            )}`}
      </div>
      <div style={s.actions}>
        {reviewButtons(item.recommendation, ctl.t).map(b => (
          <Button disabled={held} key={b.id} onClick={() => act(b.id, b.label)} size="sm" variant={b.variant}>
            {b.label}
          </Button>
        ))}
      </div>
      <div style={s.actions}>
        <SnoozeMenu itemKey={vm.key} />
      </div>
      <div style={s.helper}>{ctl.t('needsYou.undoNote')}</div>
    </>
  )
  return <TwoColumn left={left} right={right} />
}

function ApprovalPanel(props: { item: ApprovalItem; vm: ItemVM }) {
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

function ClarifyPanel(props: { item: ClarifyItem; vm: ItemVM }) {
  const { item } = props
  return (
    <TwoColumn
      left={
        <div style={s.actions}>
          <OpenThread profile={item.profile} sessionId={item.sessionId} />
          <SnoozeMenu itemKey={props.vm.key} />
        </div>
      }
      right={null}
    />
  )
}

function FailedPanel(props: { item: FailedItem; vm: ItemVM; sessionId: string | null }) {
  const ctl = usePage()
  const { item } = props
  const error = item.job.last_delivery_error ?? item.job.last_error
  return (
    <TwoColumn
      left={
        <>
          {error === null || error === '' ? null : (
            <div style={s.text}>
              <span style={{ color: color.tertiary }}>{ctl.t('needsYou.lastError')}: </span>
              {error}
            </div>
          )}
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
