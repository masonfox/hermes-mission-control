// The browser side of the Reports deep link. Guarded, so the node tests (no window) run the page untouched.
// Opening pushes one history entry through the host router (`host.navigate`), stepping between runs replaces the
// URL without adding entries (`history.replaceState`, keeping the router's own history.state), and Back closes.
import { host } from '@hermes/plugin-sdk'
import { LIST_PATH, reportPath } from '../core/report-route.ts'

export function currentHash(): string {
  return typeof location === 'undefined' ? '' : location.hash
}

/** Opens the viewer's URL as a new history entry. */
export function pushViewerUrl(report: string, run: string | null): void {
  host.navigate(reportPath(report, run))
}

/** Updates the URL for another run (or no viewer) without adding a history entry. */
export function replaceViewerUrl(report: string | null, run: string | null): void {
  if (typeof history === 'undefined') return
  history.replaceState(history.state, '', `#${report === null ? LIST_PATH : reportPath(report, run)}`)
}

export function historyBack(): void {
  if (typeof history !== 'undefined') history.back()
}

/** Calls `fn` on Back/Forward and on a hand-edited hash; returns the remover. No-op without a window. */
export function listenUrl(
  add: (target: EventTarget, type: string, fn: EventListener) => () => void,
  fn: () => void
): () => void {
  if (typeof window === 'undefined') return () => undefined
  const offs = [add(window, 'popstate', fn), add(window, 'hashchange', fn)]
  return () => {
    for (const off of offs) off()
  }
}
