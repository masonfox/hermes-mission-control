// Reports grouped by type (reports-feed "Reports are grouped by type"): one row per job_id, the latest run on the
// row, every run in the viewer's rail. Pure: the page model calls these, components only lay the result out.
import type { ReportVM } from './page-model.ts'
import type { Translate } from './translate.ts'
import { enT } from './translate.ts'

/** The rail shows this many most recent runs, then a "Show older" control (design Q9). */
export const RAIL_CAP = 30

export interface ReportGroupVM {
  /** Row id (focus registry, aria): one per type and archive state. */
  key: string
  /** The grouping key and the deep link's `report` value. */
  jobId: string
  title: string
  bot: string
  botName: string
  /** Newest first. */
  runs: ReportVM[]
  latest: ReportVM
  unreadCount: number
  anyUnread: boolean
  /** The latest run's delivery in the page clock format. */
  delivered: string
  /** "Fri, Dec 4 · 7:01 AM": the tooltip's exact time. */
  deliveredLong: string
  /** One plain-text line from the latest run (summarizeReport), or "Run in progress". Never raw markdown. */
  summary: string
  archived: boolean
}

function stripLine(line: string): string {
  return line
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
    .replace(/^\s*>+\s?/, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(^|\s)_+([^_]+?)_+(?=\s|$|[.,;:!?])/g, '$1$2')
    .replace(/[*`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The one-line summary of a report (design section 5.4). The gateway's preview is the first 280 characters of the
 * raw markdown, so it is cleaned first: markdown syntax stripped, heading, table and rule lines skipped, and the
 * first line with at least 40 characters wins, else the last non-empty line.
 */
export function summarizeReport(preview: string): string {
  const lines = preview
    .split(/\n+/)
    .map(l => l.trim())
    .filter(l => l !== '')
  const text: string[] = []
  for (const l of lines) {
    if (/^#{1,6}(\s|$)/.test(l) || /^\|/.test(l) || /^(-{3,}|\*{3,}|_{3,})$/.test(l) || /^```/.test(l)) continue
    const t = stripLine(l)
    if (t === '') continue
    if (t.length >= 40) return t
    text.push(t)
  }
  if (text.length > 0) return text[text.length - 1] as string
  // Only headings were found: the last heading, without its marks.
  const last = lines[lines.length - 1]
  return last === undefined ? '' : stripLine(last.replace(/^#{1,6}\s*/, ''))
}

/** The run order everywhere: newest first (ties by session id so the order is stable). */
export function runOrder(a: ReportVM, b: ReportVM): number {
  return b.deliveredAt - a.deliveredAt || (a.item.session_id < b.item.session_id ? -1 : 1)
}

/**
 * One group per job_id (a run without a job_id is its own group). Groups with any unread run come first, then the
 * newest latest run (design Q2). Runs inside a group are newest first.
 */
export function buildReportGroups(runs: readonly ReportVM[], archived: boolean, t: Translate = enT): ReportGroupVM[] {
  const byJob = new Map<string, ReportVM[]>()
  for (const r of runs) {
    const id = r.jobId === '' ? `session:${r.item.session_id}` : r.jobId
    const list = byJob.get(id)
    if (list === undefined) byJob.set(id, [r])
    else list.push(r)
  }
  const groups: ReportGroupVM[] = []
  for (const [jobId, list] of byJob) {
    const sorted = [...list].sort(runOrder)
    const latest = sorted[0] as ReportVM
    const unreadCount = sorted.filter(r => r.unread).length
    const anyUnread = unreadCount > 0
    groups.push({
      key: `reportgroup:${archived ? 'archived' : 'live'}:${jobId}`,
      jobId,
      title: latest.title,
      bot: latest.bot,
      botName: latest.botName,
      runs: sorted,
      latest,
      unreadCount,
      anyUnread,
      delivered: latest.delivered,
      deliveredLong: latest.deliveredLong,
      summary: latest.item.running ? t('reports.runInProgress') : summarizeReport(latest.preview),
      archived
    })
  }
  return groups.sort(
    (a, b) =>
      Number(b.anyUnread) - Number(a.anyUnread) ||
      b.latest.deliveredAt - a.latest.deliveredAt ||
      (a.jobId < b.jobId ? -1 : 1)
  )
}

/** How many rail rows show: all up to RAIL_CAP, the current run's position included, or every run once expanded. */
export function railVisibleCount(total: number, currentIndex: number, expanded: boolean): number {
  if (expanded || total <= RAIL_CAP || currentIndex >= RAIL_CAP) return total
  return RAIL_CAP
}

/** Where the viewer goes after the viewed run is archived: the next older run, else the next newer, else closed. */
export function nextAfterArchive(runs: readonly ReportVM[], index: number): ReportVM | null {
  return runs[index + 1] ?? runs[index - 1] ?? null
}

export interface ViewerTarget {
  group: ReportGroupVM
  run: ReportVM
}

/**
 * Resolves a deep link or a click to the group and run to show. A known `report` with no (or an unknown) `run` falls
 * back to that type's latest run; a `run` that is archived is found in the archived groups; an unknown `report` is
 * null (the list shows, design 5.5).
 */
export function resolveViewer(
  live: readonly ReportGroupVM[],
  archived: readonly ReportGroupVM[],
  jobId: string,
  runId: string | null
): ViewerTarget | null {
  const inGroup = (g: ReportGroupVM | undefined): ViewerTarget | null => {
    if (g === undefined) return null
    const run = runId === null ? undefined : g.runs.find(r => r.item.session_id === runId)
    return { group: g, run: run ?? g.latest }
  }
  const liveGroup = live.find(g => g.jobId === jobId)
  if (runId !== null) {
    const hit = [liveGroup, archived.find(g => g.jobId === jobId)].find(g =>
      g?.runs.some(r => r.item.session_id === runId)
    )
    if (hit !== undefined) return inGroup(hit)
  }
  return inGroup(liveGroup ?? archived.find(g => g.jobId === jobId))
}
