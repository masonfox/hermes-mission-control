// The Reports deep link (reports-feed "Reports viewer has a deep link"): `#/mission-control?report=<job_id>&run=<session_id>`.
// The query rides inside the hash, because the host's HashRouter matches a contributed route on its pathname only
// (`/mission-control`) and keeps the query in `location.search`. A path form (`/mission-control/reports/<job>/<run>`)
// would not match the plugin's route at all. docs/design/reports-modal/ac27-proof/ shows both against the host router.
import { PAGE_PATH } from './ids.ts'

export interface ReportRoute {
  report: string
  /** The run's session id, or null for the type's latest run. */
  run: string | null
}

/** Parses a location hash (`#/mission-control?report=a&run=b`). Null when it is not a Reports deep link. */
export function parseReportHash(hash: string): ReportRoute | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  const cut = raw.indexOf('?')
  if (cut < 0 || raw.slice(0, cut) !== PAGE_PATH) return null
  const q = new URLSearchParams(raw.slice(cut + 1))
  const report = q.get('report')
  if (report === null || report === '') return null
  const run = q.get('run')
  return { report, run: run === null || run === '' ? null : run }
}

/** The router path (no leading `#`) for a viewer state; `run` is omitted for the latest run. */
export function reportPath(report: string, run: string | null): string {
  const q = new URLSearchParams({ report })
  if (run !== null) q.set('run', run)
  return `${PAGE_PATH}?${q.toString()}`
}

/** The page path with no viewer. */
export const LIST_PATH = PAGE_PATH
