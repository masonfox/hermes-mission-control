// Reports (reports-feed): unread first with a bold title and a dot; opening expands in place, marks it read through
// the Inbox, shows the full text (session.transcript when the gateway has it) and a "Continue with <bot>" reply
// box that starts empty. Archive = Inbox read + the plugin's server-side archive list.
import { Button, queryClient, useQuery } from '@hermes/plugin-sdk'
import { useEffect, useRef, useState } from 'react'
import { routeConnection } from '../core/gateway-types.ts'
import type { GatewaySnapshot, ReportVM } from '../core/page-model.ts'
import { uuidV4 } from '../core/uuid.ts'
import { noteGating, replyBoxInitialState } from '../core/view-model.ts'
import { KEYS } from '../data/keys.ts'
import { useMC } from './context.tsx'
import { usePage } from './page-ctl.tsx'
import { OpenThread, ReplyBox, Row } from './parts.tsx'
import { color, s } from './styles.ts'

export function ReportsSection(props: {
  reports: ReportVM[]
  archived: ReportVM[]
  showArchived: boolean
  onToggleArchived: () => void
  gaps: string[]
}) {
  const ctl = usePage()
  return (
    <>
      {props.gaps.map(g => (
        <div key={g} style={s.gap}>
          <span>{g}</span>
        </div>
      ))}
      {props.reports.length === 0 ? <div style={s.empty}>{ctl.t('reports.empty')}</div> : null}
      {props.reports.map(r => (
        <ReportRow key={r.key} vm={r} />
      ))}
      {props.showArchived && props.archived.length > 0 ? (
        <>
          <div style={{ ...s.small, ...s.dim, padding: '12px 12px 2px' }}>{ctl.t('reports.archivedHeading')}</div>
          {props.archived.map(r => (
            <ReportRow key={r.key} vm={r} />
          ))}
        </>
      ) : null}
      {props.archived.length > 0 || props.showArchived ? (
        <div style={{ padding: '6px 12px 8px' }}>
          <Button onClick={props.onToggleArchived} size="sm" variant="text">
            {props.showArchived
              ? ctl.t('actions.hideArchived')
              : `${ctl.t('actions.showArchived')} (${ctl.t('reports.archivedCount', props.archived.length)})`}
          </Button>
        </div>
      ) : null}
    </>
  )
}

/** Updates one report's unread flag in the shared cache (the server is the source of truth on the next poll). */
export function setUnreadLocally(profile: string, sessionId: string, unread: boolean): void {
  queryClient.setQueryData<GatewaySnapshot | undefined>(KEYS.gateway, old =>
    old === undefined
      ? old
      : {
          ...old,
          profiles: old.profiles.map(p =>
            p.profile !== profile
              ? p
              : { ...p, reports: p.reports.map(r => (r.session_id === sessionId ? { ...r, unread } : r)) }
          )
        }
  )
}

function ReportRow(props: { vm: ReportVM }) {
  const { vm } = props
  const ctl = usePage()
  const head = (
    // Aligned columns: a fixed unread-dot column, so read and unread titles start at the same position.
    <div style={s.reportGrid}>
      {vm.unread ? <span aria-label={ctl.t('reports.unread')} role="img" style={s.dotUnread} /> : <span />}
      <div style={{ minWidth: 0 }}>
        <div style={{ overflowWrap: 'anywhere' }}>
          <span style={{ ...s.title, fontWeight: vm.unread ? 600 : 400 }}>{vm.title}</span>
          <span style={{ ...s.small, color: color.tertiary }}>
            {' · '}
            {vm.botName} · {vm.delivered}
          </span>
        </div>
        {vm.preview === '' ? null : (
          <div
            style={{
              ...s.line,
              color: color.tertiary,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden'
            }}
          >
            {vm.preview}
          </div>
        )}
      </div>
    </div>
  )
  return (
    <Row head={head} id={vm.key}>
      <ReportPanel vm={vm} />
    </Row>
  )
}

function ReportPanel(props: { vm: ReportVM }) {
  const { vm } = props
  const ctl = usePage()
  const { ds, actions } = useMC()
  const [text, setText] = useState(replyBoxInitialState().value)
  const [busy, setBusy] = useState(false)
  const lastSend = useRef<{ text: string; id: string } | null>(null)
  const gate = noteGating(text, ctl.t)
  const profile = vm.item.profile
  // Writes and the transcript read go back through the route the item was read from.
  const route = vm.item.route ?? profile
  const sessionId = vm.item.session_id

  // Opening marks it read, through the Inbox's own read state (once per open).
  useEffect(() => {
    if (!vm.unread) return
    setUnreadLocally(profile, sessionId, false)
    actions.setRead(route, sessionId, true).catch(() => {
      setUnreadLocally(profile, sessionId, true)
    })
  }, [])

  const full = useQuery<string | null>({
    queryKey: KEYS.report(routeConnection(vm.item.route), profile, sessionId),
    queryFn: () => ds.loadReportText(route, sessionId),
    staleTime: 5 * 60_000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    retry: false
  })

  const send = async () => {
    if (gate.note === null || vm.item.running) return
    // One stable submission id per message, reused if the same text is sent again after a failure.
    const prior = lastSend.current
    const id = prior !== null && prior.text === gate.note ? prior.id : uuidV4()
    lastSend.current = { text: gate.note, id }
    setBusy(true)
    try {
      await actions.submitReply(route, vm.item, gate.note, id)
      lastSend.current = null
      setText('')
      ctl.toast('success', ctl.t('reports.replySent', vm.bot))
      ctl.refresh('gateway')
    } catch {
      ctl.toast('error', ctl.t('reports.replyFailed'))
    } finally {
      setBusy(false)
    }
  }

  const markUnread = async () => {
    setUnreadLocally(profile, sessionId, true)
    try {
      await actions.setRead(route, sessionId, false)
    } catch {
      setUnreadLocally(profile, sessionId, false)
      ctl.toast('error', ctl.t('needsYou.sendFailed'))
    }
  }

  const archive = () => ctl.archiveReport(route, sessionId, vm.key)

  const body = full.isLoading ? (
    <div style={s.dim}>{ctl.t('reports.loadingFull')}</div>
  ) : full.data !== null && full.data !== undefined ? (
    <div style={{ ...s.text, color: color.primary }}>{full.data}</div>
  ) : (
    <>
      <div style={{ ...s.text, color: color.primary }}>{vm.preview}</div>
      <div style={s.helper}>{ctl.t('reports.fullTextUnavailable')}</div>
    </>
  )

  return (
    <div style={{ padding: ctl.narrow ? '0 10px 12px 10px' : '0 12px 14px 30px', display: 'grid', gap: 10 }}>
      {body}
      <ReplyBox
        disabled={vm.item.running}
        label={ctl.t('reports.continueWith', vm.bot)}
        onChange={setText}
        placeholder={ctl.t('reports.replyPlaceholder', vm.bot)}
        value={text}
      />
      {vm.item.running ? <div style={s.helper}>{ctl.t('reports.replyDisabledRunning')}</div> : null}
      <div style={s.actions}>
        {gate.showSend && !vm.item.running ? (
          <Button disabled={busy} onClick={() => void send()} size="sm" variant="default">
            {ctl.t('actions.send')}
          </Button>
        ) : null}
        <OpenThread profile={profile} sessionId={sessionId} />
        {vm.archived ? (
          <Button onClick={() => void ctl.stateOp({ op: 'unarchive', key: vm.key })} size="sm" variant="ghost">
            {ctl.t('actions.unarchive')}
          </Button>
        ) : (
          <>
            <Button onClick={() => void markUnread()} size="sm" variant="ghost">
              {ctl.t('actions.markUnread')}
            </Button>
            <Button onClick={() => void archive()} size="sm" variant="ghost">
              {ctl.t('actions.archive')}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
