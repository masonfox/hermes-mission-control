// The whole page as one pure value: every string the page shows (headline, since line, totals, item meta, bot rows,
// cron lines, report rows, gap labels) is produced here from the loaded sources, so a test can render the page model
// and check it (e.g. that every clock time uses the one 12-hour format). Components only lay it out.

import type { BotUrgency } from './bot-order.ts'
import { botUrgency, byUrgency, isQuietIdle } from './bot-order.ts'
import type { Classified, NeedsYouItem } from './classify.ts'
import { classify } from './classify.ts'
import { failureStreak, isAged, isFailingStatus } from './failure.ts'
import type { InboxItem, WaitingSession } from './gateway-types.ts'
import type { SourceGap } from './headline.ts'
import { headline, sinceLastVisit, sinceLine, sourceName } from './headline.ts'
import type { ReportGroupVM } from './report-groups.ts'
import { buildReportGroups } from './report-groups.ts'
import {
  formatClock,
  formatDayClock,
  formatDuration,
  formatLongDate,
  formatRelativeNext,
  formatRunDate,
  formatSpan,
  waitText
} from './time.ts'
import type { CardName, LinePart, TotalsPart } from './totals.ts'
import {
  botStatusParts,
  cardName,
  cardNameText,
  cronLine,
  cronNextClock,
  orderBots,
  quietNoteLine,
  totalsParts,
  unavailableLine,
  waitingByBot
} from './totals.ts'
import type { Translate } from './translate.ts'
import { enT } from './translate.ts'
import type { CronJob, StateResponse, Summary } from './types.ts'
import { EMPTY_STATE } from './types.ts'
import { matchesQuery, recLabel } from './view-model.ts'

// ── Loaded sources (what the data layer hands the page) ──

/** `kanbanLastGoodAt`: epoch seconds of the last summary whose board read succeeded (kanban.ok), or null. It is
 * tracked apart from the summary transport so a reachable backend with a failing board keeps the older time. */
export type SummarySource =
  | { ok: true; summary: Summary; at: number; kanbanLastGoodAt?: number | null }
  | { ok: false; error: string; lastGoodAt: number | null; kanbanLastGoodAt?: number | null }

export interface StateSource {
  /** False when GET /state failed or the backend reported the file unreadable (state is then empty). */
  ok: boolean
  response: StateResponse
}

export interface ProfileSnapshot {
  profile: string
  /** False when this profile's gateway could not be read completely (a failed or malformed read, dropped rows, or
   * an unknown approval lookup): a labeled gap. `reports` holds only rows that were read and valid (none when
   * `inbox.list` itself failed). */
  ok: boolean
  error: string | null
  reports: InboxItem[]
  waiting: WaitingSession[]
  /** Epoch seconds of the last successful read of this profile, or null. */
  lastGoodAt: number | null
}

export interface GatewaySnapshot {
  at: number
  profiles: ProfileSnapshot[]
}

/** Every timer / gap label in the page uses epoch seconds. */
export interface PageInput {
  now: number
  tz?: string
  summary: SummarySource | null
  state: StateSource | null
  gateway: GatewaySnapshot | null
  /** The last-visit baseline, fixed for the visit (captured at mount). */
  lastVisitAt: number | null
  filter: { bot: string | null; query: string }
  t?: Translate
  /** The host's narrow (phone) viewport: bot-row search then matches the phone status line (`phoneParts`), the text
   * shown on screen. Absent or false: desktop search over `parts`. */
  narrow?: boolean
  /** Item keys removed optimistically (a resolving write is out): left out of Needs you and everything counted from
   * it (badge, headline, empty state, totals). */
  hidden?: ReadonlySet<string>
}

// ── View models ──

export interface ItemVM {
  key: string
  item: NeedsYouItem
  tag: string
  bot: string | null
  botName: string
  /** Card items: title + id; other kinds: a plain title (id null). */
  title: { title: string; id: string | null }
  wait: string
  stale: boolean
  /** Epoch seconds the item has waited since. */
  since: number
  /** Waiting more than 24 h: the wait is drawn amber (the age tint). Never red. */
  aged: boolean
  /** One-line status shown collapsed: only the failed kind has one; descriptions live in the expansion. */
  line: string | null
  /** The recommended option or review action, shown as "Rec: …" on the collapsed row; null when none. */
  rec: string | null
  /** The same recommendation unclamped (the phone shows it whole; desktop keeps the clamped `rec`). */
  recFull: string | null
  search: (string | null)[]
}

export interface ActiveVM {
  card: CardName
  status: 'running' | 'ready'
  latest: string | null
  /** Running cards only: how long the card has run, from the board's `since` (started_at; the latest event or the
   * creation time when the board has no start time). Null for ready cards. No separate last-activity time exists in
   * the board payload, so the card's `latest` text is the only last-activity figure. */
  elapsed: string | null
}

/** A job's state for the phone pill: its text, and the tone that tints the pill and colors its leading dot
 * (ok: green; bad: failed or delivery failed, red; neutral: paused or not run yet). */
export interface JobStatusVM {
  text: string
  tone: 'ok' | 'bad' | 'neutral'
}

export interface JobVM {
  key: string
  name: string
  /** Desktop: "infra scout · ok · last checked 7:01 AM · next in 1h 6m". */
  line: string
  failing: boolean
  /** Phone job card: the status pill, and the LAST / NEXT fields in the day-prefixed clock. */
  status: JobStatusVM
  /** "Today 7:01 AM", or "Never" when the job has never run. */
  last: string
  /** Relative: "in 1h 6m" ("due now" when overdue); "Paused" when paused or disabled; "—" when there is no next run. */
  next: string
  /** The absolute next time ("Fri 7:00 AM"), shown as the tooltip of the relative text; null when `next` is not a time. */
  nextAbs: string | null
}

export interface BotRowVM {
  bot: string
  name: string
  tone: 'good' | 'muted' | 'warn' | 'bad'
  parts: LinePart[]
  /** The phone status line: `parts` with the scheduled figure labeled "<n> scheduled cards". */
  phoneParts: LinePart[]
  /** "3 jobs · last checked 11:55 AM · next in 3h 8m". */
  cron: string
  /** The absolute next-run clock for the cron line's tooltip; null when the line carries no next time. */
  cronTitle: string | null
  /** 0 waiting on you, 1 running, 2 ready / scheduled / quiet failure, 3 idle: the row order. */
  urgency: BotUrgency
  /** Healthy idle with no jobs: shown as one quiet line, not a full row. */
  quietIdle: boolean
  /** The phone jobs gap text ("job state unavailable" / "no scheduled jobs") when the profile's job state is missing,
   * unreadable or has no jobs, else null. Chosen from the cron profile state, so an unreadable profile that still
   * carries a jobs array shows the gap on phone, never job cards. Desktop rendering and search do not use it. */
  jobsGap: string | null
  /** Quiet failure notes (red dot): "infra scout failed 11:00 AM · next run 3:00 PM". */
  notes: string[]
  /** "unavailable · last good data 11:55 AM" when this profile's gateway cannot be read. */
  unavailable: string | null
  active: ActiveVM[]
  jobs: JobVM[]
  waitingOnYou: number
}

export interface ReportVM {
  key: string
  item: InboxItem
  /** The grouping key (the cron job's id). */
  jobId: string
  title: string
  bot: string
  botName: string
  /** Delivery epoch seconds (runs sort on it). */
  deliveredAt: number
  delivered: string
  /** The run in the viewer's rail: "Fri Dec 4, 7:01 AM" (weekday + date + time). */
  runLabel: string
  /** The viewer header's exact time: "Fri, Dec 4 · 7:01 AM". */
  deliveredLong: string
  /** "4h ago". */
  age: string
  preview: string
  unread: boolean
  archived: boolean
}

/** A Needs-you item hidden by an active snooze, for the Snoozed view. */
export interface SnoozedVM extends ItemVM {
  /** When the snooze ends (epoch seconds) and the same time in the page format. */
  until: number
  untilText: string
}

export interface PageModel {
  loading: boolean
  headline: string
  since: string | null
  needsYou: ItemVM[]
  /** True when Needs you has nothing at all (before search/filter) once the first load is complete, for the calm
   * empty state. */
  needsYouEmpty: boolean
  /** The longest current wait among the visible Needs-you items ("2d"), for the section header; null when none. */
  oldestWait: string | null
  /** The oldest wait is past the 24 h age tint. */
  oldestAged: boolean
  /** Items hidden by an active snooze (after search and bot filter), soonest to resurface first. */
  snoozed: SnoozedVM[]
  /** All actively snoozed items before search/filter, for the toggle count. */
  snoozedCount: number
  needsYouGaps: string[]
  totals: string | null
  /** The same figures as `totals`, one per phone chip (null exactly when `totals` is). */
  totalsParts: TotalsPart[] | null
  /** "Counts may be incomplete." when `totals` carries it (shown under the phone chips); else null. */
  totalsNote: string | null
  inFlightGap: string | null
  bots: BotRowVM[]
  /** Every visible run (flat, unread first then newest): the search match and the archive shortcut's source. */
  reports: ReportVM[]
  archived: ReportVM[]
  /** One group per report type (job_id), unread types first, then newest; archived runs are not in them. */
  reportGroups: ReportGroupVM[]
  /** Archived runs grouped the same way, shown under "Show archived". */
  archivedGroups: ReportGroupVM[]
  reportsGaps: string[]
  savedStateLabel: string | null
  /** Every bot seen anywhere, for the "All bots" filter. */
  botOptions: string[]
  /** Visible (non-snoozed) Needs-you count, before search/filter: the nav badge. */
  badgeCount: number
  /** The board as read: Needs-you items removed optimistically (`hidden`) are still in it. */
  classified: Classified
}

const NONE_BOTS = new Set(['', 'none', 'unassigned'])

function gapLine(source: string, lastGood: number | null, now: number, tz: string | undefined, t: Translate): string {
  const parts = [t('gaps.cantReach', source)]
  if (lastGood !== null) parts.push(t('gaps.lastGood', formatClock(lastGood, now, tz)))
  return parts.join(' · ')
}

function itemVM(item: NeedsYouItem, now: number, tz: string | undefined, t: Translate): ItemVM {
  // Bot names as written: the lowercase profile name (only the headline capitalizes its sentence start).
  const botName = item.bot === null ? t('needsYou.unassigned') : item.bot
  const base = {
    rec: recLabel(item, t),
    recFull: recLabel(item, t, true),
    key: item.key,
    item,
    tag: t(`tags.${item.kind}`),
    bot: item.bot,
    botName,
    wait: waitText(item.since, now, t),
    stale: item.stale,
    since: item.since,
    aged: isAged(item.since, now)
  }
  switch (item.kind) {
    case 'decision':
      return {
        ...base,
        title: cardName(item.card.title, item.card.id),
        // No collapsed description: the expanded panel shows it, once (see decisionText).
        line: null,
        search: [item.card.title, item.card.id, item.ask.question]
      }
    case 'review':
      return {
        ...base,
        title: cardName(item.card.title, item.card.id),
        line: null,
        search: [item.card.title, item.card.id, item.summary]
      }
    case 'approval': {
      const title = item.sessionTitle ?? item.approval.description
      return {
        ...base,
        title: { title: title === '' ? t('needsYou.approvalAsks', botName) : title, id: null },
        line: null,
        search: [title, item.approval.command, item.approval.description, item.sessionId]
      }
    }
    case 'clarify':
      return {
        ...base,
        title: { title: item.sessionTitle ?? t('needsYou.clarifyWaiting', botName, null), id: null },
        line: null,
        search: [item.sessionTitle, item.question, item.sessionId]
      }
    case 'failed':
      return {
        ...base,
        title: { title: item.job.name, id: null },
        line:
          item.job.last_run_at === null
            ? null
            : t('needsYou.failedLine', item.job.name, item.streak, formatClock(item.job.last_run_at, now, tz)),
        search: [item.job.name, item.job.id, item.job.last_error]
      }
  }
}

function jobStatus(job: CronJob, t: Translate): JobStatusVM {
  if (isFailingStatus(job.last_status)) {
    return {
      text: job.last_status === 'delivery_failed' ? t('inFlight.status.deliveryFailed') : t('inFlight.status.failed'),
      tone: 'bad'
    }
  }
  if (job.paused || !job.enabled) return { text: t('inFlight.status.paused'), tone: 'neutral' }
  if (job.last_status === null) return { text: t('inFlight.status.notRun'), tone: 'neutral' }
  return { text: t('inFlight.status.ok'), tone: 'ok' }
}

function jobVM(profile: string, job: CronJob, now: number, tz: string | undefined, t: Translate): JobVM {
  // The desktop line keeps the failure-first status; the phone pill puts paused or disabled first, so it agrees
  // with the "Paused" NEXT field (the failure indicator still comes from `failing`).
  const status = jobStatus(job, t)
  const paused = job.paused || !job.enabled
  const pill: JobStatusVM = paused ? { text: t('inFlight.status.paused'), tone: 'neutral' } : status
  const parts = [job.name, status.text]
  if (job.last_run_at !== null) parts.push(t('inFlight.lastChecked', formatClock(job.last_run_at, now, tz)))
  if (job.enabled && !job.paused && job.next_run_at !== null)
    parts.push(t('inFlight.next', formatRelativeNext(job.next_run_at, now, t) ?? formatClock(job.next_run_at, now, tz)))
  return {
    key: `${profile}:${job.id}`,
    name: job.name,
    line: parts.join(' · '),
    failing: failureStreak(job) > 0,
    status: pill,
    last: job.last_run_at === null ? t('inFlight.never') : formatDayClock(job.last_run_at, now, tz, t),
    next: paused
      ? t('inFlight.pausedNext')
      : job.next_run_at === null
        ? t('inFlight.noNext')
        : (formatRelativeNext(job.next_run_at, now, t) ?? formatDayClock(job.next_run_at, now, tz, t)),
    nextAbs: paused || job.next_run_at === null ? null : formatDayClock(job.next_run_at, now, tz, t)
  }
}

function reportVM(r: InboxItem, archived: boolean, now: number, tz: string | undefined, t: Translate): ReportVM {
  return {
    key: `report:${r.profile}:${r.session_id}`,
    item: r,
    jobId: r.job_id,
    title: r.job_name === '' ? t('reports.untitled') : r.job_name,
    bot: r.profile,
    botName: r.profile,
    deliveredAt: r.delivered_at,
    delivered: formatClock(r.delivered_at, now, tz),
    runLabel: formatRunDate(r.delivered_at, tz),
    deliveredLong: formatLongDate(r.delivered_at, tz),
    age: t('reports.ago', formatDuration(now - r.delivered_at, t)),
    preview: r.preview,
    unread: r.unread,
    archived
  }
}

export function buildPage(input: PageInput): PageModel {
  const t = input.t ?? enT
  const { now, tz } = input
  const summary = input.summary?.ok === true ? input.summary.summary : null
  const kanbanOk = summary?.kanban.ok === true
  const state = input.state?.response.state ?? EMPTY_STATE
  const profiles = input.gateway?.profiles ?? []

  const board = classify({
    now,
    cards: kanbanOk ? summary.kanban.cards : [],
    cron: summary?.cron ?? [],
    waiting: profiles.flatMap(p => p.waiting),
    reports: profiles.flatMap(p => p.reports),
    state: { snoozes: state.snoozes, archived: state.archived }
  })
  const hidden = input.hidden
  const classified =
    hidden === undefined || hidden.size === 0
      ? board
      : { ...board, needsYou: board.needsYou.filter(i => !hidden.has(i.key)) }

  // Gaps: the board, each profile's job state, each profile's gateway, and an unreadable saved state (classified
  // with no snoozes, so a snoozed item counts as waiting).
  const stateOk = input.state === null || (input.state.ok && input.state.response.ok)
  const gaps: SourceGap[] = []
  if (!stateOk) gaps.push({ kind: 'state' })
  if (input.summary !== null && !kanbanOk) gaps.push({ kind: 'board' })
  for (const c of summary?.cron ?? []) if (c.state === 'unreadable') gaps.push({ kind: 'jobs', profile: c.profile })
  for (const p of profiles) if (!p.ok) gaps.push({ kind: 'gateway', profile: p.profile })

  const boardLastGood = input.summary?.kanbanLastGoodAt ?? null
  const boardGap =
    input.summary !== null && !kanbanOk ? gapLine(sourceName({ kind: 'board' }, t), boardLastGood, now, tz, t) : null
  const gatewayGaps = profiles
    .filter(p => !p.ok)
    .map(p => gapLine(sourceName({ kind: 'gateway', profile: p.profile }, t), p.lastGoodAt, now, tz, t))

  // The first load is complete only when every source has settled (the loaders never throw: a failure settles as a
  // labeled gap). Until then there is no headline and no badge, so a partial read never reads as "nothing needs you".
  const loading = input.summary === null || input.gateway === null || input.state === null
  const recentDone = kanbanOk ? summary.kanban.recent_done : []
  const since = sinceLastVisit({
    lastVisitAt: input.lastVisitAt,
    items: classified.needsYou,
    reports: classified.reports,
    recentDone
  })
  const head = loading
    ? ''
    : headline(
        {
          items: classified.needsYou,
          quietNotes: classified.inFlightNotes,
          gaps,
          lastVisitAt: input.lastVisitAt,
          cardsDoneSince: kanbanOk ? (since?.cardsDone ?? null) : null,
          now,
          tz
        },
        t
      )

  // Filters.
  const { bot, query } = input.filter
  const botOk = (b: string | null) => bot === null || b === bot
  const needsYou = classified.needsYou
    .map(i => itemVM(i, now, tz, t))
    .filter(vm => botOk(vm.bot) && matchesQuery([...vm.search, vm.title.title, vm.title.id], query))

  const untilByKey = new Map(state.snoozes.map(sn => [sn.key, sn.until]))
  const snoozed: SnoozedVM[] = classified.snoozed
    .map(i => ({ vm: itemVM(i, now, tz, t), until: untilByKey.get(i.key) ?? 0 }))
    .filter(({ vm }) => botOk(vm.bot) && matchesQuery([...vm.search, vm.title.title, vm.title.id], query))
    .sort((a, b) => a.until - b.until)
    .map(({ vm, until }) => ({ ...vm, until, untilText: formatClock(until, now, tz) }))

  // Bot rows.
  const cronBy = new Map((summary?.cron ?? []).map(c => [c.profile, c]))
  const gatewayBy = new Map(profiles.map(p => [p.profile, p]))
  const allBots = orderBots(
    [
      ...(kanbanOk ? Object.keys(summary.kanban.bots) : []),
      ...(summary?.profiles ?? []),
      ...(summary?.cron ?? []).map(c => c.profile),
      ...profiles.map(p => p.profile),
      ...classified.needsYou.map(i => i.bot ?? '')
    ].filter(b => !NONE_BOTS.has(b))
  )
  const waiting = waitingByBot(classified.needsYou)
  const cardIds = new Set(
    [...classified.needsYou, ...classified.snoozed].flatMap(i =>
      i.kind === 'decision' || i.kind === 'review' ? [i.card.id] : []
    )
  )
  const bots: BotRowVM[] = byUrgency(
    allBots
      .filter(b => botOk(b))
      .map(b => {
        const board = kanbanOk ? summary.kanban.bots[b] : undefined
        const n = waiting.get(b) ?? 0
        const parts = botStatusParts({ board, waitingOnYou: n, needsYouCardIds: cardIds }, t)
        const phoneParts = botStatusParts({ board, waitingOnYou: n, needsYouCardIds: cardIds, labeled: true }, t)
        const notes = classified.inFlightNotes.filter(q => q.profile === b).map(q => quietNoteLine(q, now, tz, t))
        const gw = gatewayBy.get(b)
        const unavailable = gw !== undefined && !gw.ok ? unavailableLine(gw.lastGoodAt, now, tz, t) : null
        const active = (board?.active ?? [])
          .filter(c => !cardIds.has(c.id))
          .slice(0, 3)
          .map(c => ({
            card: cardName(c.title, c.id),
            status: c.status,
            latest: c.latest,
            elapsed: c.status === 'running' && c.since > 0 ? formatSpan(now - c.since, t) : null
          }))
        const cronProfile = cronBy.get(b)
        const cron = summary === null ? t('gaps.jobStateUnavailable') : cronLine(cronProfile, now, tz, t)
        const cronTitle = summary === null ? null : cronNextClock(cronProfile, now, tz, t)
        const jobsGap =
          summary === null || cronProfile === undefined || cronProfile.state !== 'ok' || cronProfile.jobs.length === 0
            ? cron
            : null
        const jobs = (cronProfile?.jobs ?? []).map(j => jobVM(b, j, now, tz, t))
        const tone: BotRowVM['tone'] =
          unavailable !== null
            ? 'muted'
            : (board?.running ?? 0) > 0 || (board?.ready ?? 0) > 0
              ? 'good'
              : notes.length > 0
                ? 'bad'
                : 'muted'
        const facts = { board, waitingOnYou: n, notes: notes.length, unavailable: unavailable !== null }
        return {
          bot: b,
          name: b,
          urgency: botUrgency(facts),
          quietIdle: isQuietIdle({ ...facts, jobs: jobs.length }),
          cronTitle,
          tone,
          parts,
          phoneParts,
          cron,
          jobsGap,
          notes,
          unavailable,
          active,
          jobs,
          waitingOnYou: n
        }
      })
      .filter(row =>
        matchesQuery(
          [
            row.name,
            ...(input.narrow === true ? row.phoneParts : row.parts).map(p =>
              p.kind === 'card' ? cardNameText(p.card) : p.text
            ),
            ...row.active.map(a => cardNameText(a.card)),
            // The phone shows only the gap in place of job cards when job state is missing, so its names are hidden;
            // the quiet-failure notes it still shows are searched instead.
            ...(input.narrow === true && row.jobsGap !== null ? row.notes : row.jobs.map(j => j.name))
          ],
          query
        )
      )
  )

  const figures = kanbanOk
    ? totalsParts({ totals: summary.kanban.totals, needsYou: classified.needsYou, snoozed: classified.snoozed }, t)
    : null
  const totalsNote = kanbanOk && (gaps.length > 0 || input.state === null) ? t('gaps.notComplete') : null

  const reportMatches = (r: ReportVM) => matchesQuery([r.title, r.preview, r.item.session_id], query)
  const liveRuns = classified.reports.map(r => reportVM(r, false, now, tz, t)).filter(r => botOk(r.bot))
  const archivedRuns = classified.archivedReports.map(r => reportVM(r, true, now, tz, t)).filter(r => botOk(r.bot))
  const reports = liveRuns.filter(reportMatches)
  const archived = archivedRuns.filter(reportMatches)
  // A type matches the search when any of its runs does; its rail still lists every run of the type.
  const groupMatches = (g: ReportGroupVM) => g.runs.some(reportMatches)
  const reportGroups = buildReportGroups(liveRuns, false, t).filter(groupMatches)
  const archivedGroups = buildReportGroups(archivedRuns, true, t).filter(groupMatches)

  return {
    loading,
    headline: head,
    since: sinceLine(since, now, tz, t),
    needsYou,
    needsYouEmpty: !loading && classified.needsYou.length === 0,
    oldestWait: needsYou.length === 0 ? null : formatDuration(now - Math.min(...needsYou.map(i => i.since)), t),
    oldestAged: needsYou.some(i => i.aged),
    snoozed,
    snoozedCount: classified.snoozed.length,
    needsYouGaps: [...(boardGap === null ? [] : [boardGap]), ...gatewayGaps],
    // Board-scoped counts; when any other source (a profile's job state or gateway, the saved state) is missing
    // or the saved state is still pending they are labeled as not complete, never presented as the whole picture.
    totals:
      figures === null ? null : [...figures.map(p => p.text), ...(totalsNote === null ? [] : [totalsNote])].join(' · '),
    totalsParts: figures,
    totalsNote,
    inFlightGap: boardGap,
    bots,
    reports,
    archived,
    reportGroups,
    archivedGroups,
    reportsGaps: gatewayGaps,
    savedStateLabel: stateOk ? null : (input.state?.response.label ?? t('gaps.savedStateUnreadable')),
    botOptions: allBots,
    badgeCount: classified.needsYou.length,
    classified: board
  }
}

/** All strings of a page model, for tests (e.g. the one-time-format check). */
export function pageStrings(m: PageModel): string[] {
  const out: string[] = [m.headline, ...(m.since === null ? [] : [m.since]), ...m.needsYouGaps, ...m.reportsGaps]
  if (m.totals !== null) out.push(m.totals)
  for (const p of m.totalsParts ?? []) out.push(p.text)
  if (m.inFlightGap !== null) out.push(m.inFlightGap)
  for (const i of m.needsYou) {
    const title = i.title.id === null ? i.title.title : cardNameText({ title: i.title.title, id: i.title.id })
    out.push(i.tag, i.wait, title, ...(i.line === null ? [] : [i.line]))
  }
  for (const i of m.snoozed) out.push(i.tag, i.untilText, i.title.title)
  for (const b of m.bots) {
    out.push(b.cron, ...b.notes, ...b.jobs.map(j => j.line), ...b.parts.map(p => (p.kind === 'card' ? '' : p.text)))
    out.push(...b.phoneParts.map(p => (p.kind === 'card' ? '' : p.text)))
    for (const j of b.jobs) out.push(j.status.text, j.last, j.next)
    if (b.unavailable !== null) out.push(b.unavailable)
    for (const a of b.active) if (a.latest !== null) out.push(a.latest)
  }
  for (const r of [...m.reports, ...m.archived]) out.push(r.title, r.delivered)
  return out.filter(s => s !== '')
}
