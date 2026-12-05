// In flight (in-flight-rollup): one row per bot with a status dot and one status line ending in the accent
// "<n> waiting on you" link; a quiet red-dot failure note; the cron line; expansion lists active cards and jobs.
import { Codicon, StatusDot } from '@hermes/plugin-sdk'
import type { BotRowVM, JobVM } from '../core/page-model.ts'
import { usePage } from './page-ctl.tsx'
import { WAITLINK_ATTR } from './page-style.tsx'
import { CardTitle, Row } from './parts.tsx'
import { color, s } from './styles.ts'

// compact: when nothing needs Mason, each row collapses to one line (in-flight-rollup "Collapsed by default when
// healthy"); the cron line moves into the expansion.
export function InFlightSection(props: { rows: BotRowVM[]; gap: string | null; compact: boolean }) {
  return (
    <>
      {props.gap === null ? null : (
        <div style={s.gap}>
          <Codicon name="debug-disconnect" size={12} />
          <span>{props.gap}</span>
        </div>
      )}
      {props.rows.map(r => (
        <BotRow compact={props.compact} key={r.bot} row={r} />
      ))}
    </>
  )
}

function StatusLine(props: { row: BotRowVM }) {
  const ctl = usePage()
  const { row } = props
  if (row.unavailable !== null) return <span style={s.dim}>{row.unavailable}</span>
  // Phone: the scheduled figure reads "<n> scheduled cards" so it cannot be mistaken for the cron job count.
  const parts = ctl.narrow ? row.phoneParts : row.parts
  return (
    <span style={{ color: color.secondary }}>
      {parts.map((p, i) => {
        const sep = i === 0 ? null : <span style={s.faint}> · </span>
        if (p.kind === 'card') {
          return (
            <span key={`c${p.card.id}`}>
              {sep}
              <CardTitle id={p.card.id} keepHyphens={ctl.narrow} title={p.card.title} weight={400} />
            </span>
          )
        }
        if (p.kind === 'waiting') {
          return (
            <span key="waiting">
              {sep}
              <button
                onClick={e => {
                  e.stopPropagation()
                  ctl.filterToBot(row.bot)
                }}
                {...{ [WAITLINK_ATTR]: '' }}
                style={s.link}
                type="button"
              >
                {p.text}
              </button>
            </span>
          )
        }
        return (
          <span key={`t${i}`}>
            {sep}
            {p.text}
          </span>
        )
      })}
    </span>
  )
}

function BotRow(props: { row: BotRowVM; compact: boolean }) {
  const ctl = usePage()
  const { row } = props
  // Aligned columns (mission-control-page "Aligned row columns"): dot | bot | activity, so every row's activity text
  // starts at the same horizontal position; the expand chevron sits at the right edge.
  const head = (
    <div style={s.botGrid(ctl.narrow)}>
      {ctl.narrow ? (
        // Phone: a larger dot (8 px); the tone mapping is the same as desktop (design D6).
        <StatusDot style={s.phoneBotDot} tone={row.tone} />
      ) : (
        <StatusDot style={{ alignSelf: 'start', marginTop: 6 }} tone={row.tone} />
      )}
      <span style={{ fontWeight: 600, color: color.primary, overflowWrap: 'anywhere' }}>{row.name}</span>
      <div style={{ minWidth: 0 }}>
        <StatusLine row={row} />
        {row.notes.map(n => (
          <div key={n} style={{ ...s.meta, color: color.secondary }}>
            <span style={s.dotRed} />
            <span>{n}</span>
          </div>
        ))}
        {/* Phone: no cron line in the head; the expansion's "Scheduled jobs · <n>" heading carries the count. */}
        {props.compact || ctl.narrow ? null : <div style={s.meta}>{row.cron}</div>}
      </div>
    </div>
  )
  return (
    <Row head={head} id={`bot:${row.bot}`} {...(ctl.narrow ? { chevronTone: 'strong' as const } : {})}>
      <div style={{ padding: ctl.narrow ? '0 10px 12px 10px' : '0 12px 12px 106px', display: 'grid', gap: 6 }}>
        {props.compact && !ctl.narrow ? <div style={s.meta}>{row.cron}</div> : null}
        {row.active.length === 0 ? (
          <div style={s.dim}>{ctl.t('inFlight.noActiveCards')}</div>
        ) : (
          row.active.map(a => (
            <div key={a.card.id}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <span style={{ ...s.small, color: color.tertiary }}>
                  {ctl.t(a.status === 'running' ? 'inFlight.cardRunning' : 'inFlight.cardReady')}
                </span>
                <CardTitle id={a.card.id} keepHyphens={ctl.narrow} title={a.card.title} weight={400} />
              </div>
              {a.latest === null ? null : <div style={{ ...s.small, ...s.dim }}>{a.latest}</div>}
            </div>
          ))
        )}
        {ctl.narrow ? (
          <PhoneJobs row={row} />
        ) : row.jobs.length === 0 ? null : (
          <div style={{ marginTop: 4 }}>
            <div style={{ ...s.small, color: color.secondary, fontWeight: 600 }}>{ctl.t('inFlight.jobsHeading')}</div>
            {row.jobs.map(j => (
              <div key={j.key} style={{ ...s.meta, color: j.failing ? color.secondary : color.tertiary }}>
                {j.failing ? <span style={s.dotRed} /> : null}
                <span>{j.line}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Row>
  )
}

/**
 * Phone jobs (design D5, D7): one "Scheduled jobs · <n>" heading in place of the cron line and the separate heading
 * (or the gap text, "no scheduled jobs" / "job state unavailable", when the job state is missing, unreadable or has
 * no jobs; checked before the jobs array), then one two-line card per
 * job: the name and a state-tinted status pill led by a state-colored dot, then the LAST and NEXT fields. Every job
 * has the same fields whatever its state.
 */
function PhoneJobs(props: { row: BotRowVM }) {
  const ctl = usePage()
  const { row } = props
  // The gap is chosen from the cron profile state first: an unreadable profile never shows job cards.
  if (row.jobsGap !== null) return <div style={s.meta}>{row.jobsGap}</div>
  if (row.jobs.length === 0) return <div style={s.meta}>{row.cron}</div>
  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ ...s.small, color: color.secondary, fontWeight: 600 }}>
        {ctl.t('inFlight.jobsHeadingCount', row.jobs.length)}
      </div>
      {row.jobs.map(j => (
        <JobCard job={j} key={j.key} />
      ))}
    </div>
  )
}

function JobCard(props: { job: JobVM }) {
  const ctl = usePage()
  const { job } = props
  return (
    <div data-mc-job="" style={s.jobCard}>
      <div style={s.jobCardHead}>
        <span style={s.jobName}>{job.name}</span>
        <span data-tone={job.status.tone} style={s.jobPill(job.status.tone)}>
          <span style={s.jobPillDot(job.status.tone)} />
          {job.status.text}
        </span>
      </div>
      <div style={s.jobFields}>
        <span style={s.jobField}>
          <span style={s.fieldLabel}>{ctl.t('inFlight.lastLabel')}</span>
          <span style={s.jobValue}>{job.last}</span>
        </span>
        <span style={s.jobField}>
          <span style={s.fieldLabel}>{ctl.t('inFlight.nextLabel')}</span>
          <span style={s.jobValue}>{job.next}</span>
        </span>
      </div>
    </div>
  )
}
