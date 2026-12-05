// Reports (reports-feed): one row per report type (job_id), the latest run on the row with a one-line summary.
// Opening a row opens the latest run in the viewer (report-viewer.tsx), where every earlier run is a rail. Unread
// types first, then newest. Archive = Inbox read + the plugin's server-side archive list (per run).
import { Button, queryClient } from '@hermes/plugin-sdk'
import type { GatewaySnapshot } from '../core/page-model.ts'
import type { ReportGroupVM } from '../core/report-groups.ts'
import { KEYS } from '../data/keys.ts'
import { usePage } from './page-ctl.tsx'
import { Row } from './parts.tsx'
import { color, s } from './styles.ts'
import { v } from './viewer-style.ts'

export function ReportsSection(props: {
  groups: ReportGroupVM[]
  archivedGroups: ReportGroupVM[]
  loading: boolean
  showArchived: boolean
  onToggleArchived: () => void
  gaps: string[]
}) {
  const ctl = usePage()
  const archivedRuns = props.archivedGroups.reduce((n, g) => n + g.runs.length, 0)
  return (
    <>
      {props.gaps.map(g => (
        <div key={g} style={s.gap}>
          <span>{g}</span>
        </div>
      ))}
      {props.loading ? <SkeletonRows /> : null}
      {!props.loading && props.groups.length === 0 ? <div style={s.empty}>{ctl.t('reports.empty')}</div> : null}
      {props.groups.map(g => (
        <ReportGroupRow group={g} key={g.key} />
      ))}
      {props.showArchived && props.archivedGroups.length > 0 ? (
        <>
          <div style={{ ...s.small, ...s.dim, padding: '12px 12px 2px' }}>{ctl.t('reports.archivedHeading')}</div>
          {props.archivedGroups.map(g => (
            <ReportGroupRow group={g} key={g.key} />
          ))}
        </>
      ) : null}
      {archivedRuns > 0 || props.showArchived ? (
        <div data-mc-toggle="" style={{ padding: '6px 12px 8px' }}>
          <Button onClick={props.onToggleArchived} size="sm" variant="text">
            {props.showArchived
              ? ctl.t('actions.hideArchived')
              : `${ctl.t('actions.showArchived')} (${ctl.t('reports.archivedCount', archivedRuns)})`}
          </Button>
        </div>
      ) : null}
    </>
  )
}

/** Static placeholder rows with a report row's own padding and line boxes, so rows arriving do not move the page. */
function SkeletonRows() {
  const bar = (w: string, h: number, mt: number) => (
    <div style={{ height: h, width: w, borderRadius: 4, background: color.panel, marginTop: mt }} />
  )
  return (
    <div aria-hidden="true">
      {[0, 1, 2].map(i => (
        <div data-mc-row="" key={i} style={{ ...s.row, ...v.skelRow }}>
          {bar(i === 1 ? '38%' : '52%', 19, 0)}
          {bar('30%', 17, 2)}
          {bar(i === 2 ? '56%' : '78%', 19, 3)}
        </div>
      ))}
    </div>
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

function ReportGroupRow(props: { group: ReportGroupVM }) {
  const { group: g } = props
  const ctl = usePage()
  const head = (
    // Aligned columns: a fixed unread-dot column, so read and unread titles start at the same position.
    <div style={s.reportGrid}>
      {g.anyUnread ? <span aria-label={ctl.t('reports.unread')} role="img" style={s.dotUnread} /> : <span />}
      <div style={{ minWidth: 0 }}>
        <div style={{ overflowWrap: 'anywhere' }}>
          <span style={{ ...s.title, fontWeight: g.anyUnread ? 600 : 500 }}>{g.title}</span>
        </div>
        <div style={s.meta}>
          <span>{g.botName}</span>
          <span>·</span>
          <span title={g.deliveredLong}>{g.delivered}</span>
          <span>·</span>
          <span>
            {ctl.t('reports.runCount', g.runs.length)}
            {g.unreadCount > 1 ? ` · ${ctl.t('reports.unreadCount', g.unreadCount)}` : ''}
          </span>
        </div>
        {g.summary === '' ? null : <div style={v.groupSummary}>{g.summary}</div>}
      </div>
    </div>
  )
  // The row's accessible name is its own content (title, bot, time, run count, unread dot, summary): a name that
  // reworded the visible text would fail "label in name".
  return <Row head={head} id={g.key} popup />
}
