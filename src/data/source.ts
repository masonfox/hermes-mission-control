// The read side of the page (mission-control-data-access). Pure over an injected `host` / `rest`, so a node test
// drives it with a fake host and records every call. No SDK value import lives here.
//
// Reads, and only these:
//   REST   GET /summary, GET /state
//   RPC    inbox.list {limit: 50}, session.active_list {}, approval.pending {session_id} (waiting rows only),
//          runtime.describe (once per profile, only when a report is opened), session.transcript (opened report only)
// Never session.resume / session.events.since (they attach or mutate connection state), never a write.
import type { ClarifyRequestEvent, WaitingSession } from '../core/gateway-types.ts'
import { routeConnection } from '../core/gateway-types.ts'
import {
  guardActiveList,
  guardApprovalPending,
  guardClarifyEvent,
  guardInboxList,
  guardStateResponse,
  guardSummary,
  guardTranscript,
  isRecord,
  latestAssistantText
} from '../core/guards.ts'
import type { GatewaySnapshot, ProfileSnapshot, StateSource, SummarySource } from '../core/page-model.ts'
import { EMPTY_STATE } from '../core/types.ts'
import type { HostLike, RestLike, Route } from './host.ts'
import { errorText, routeName } from './host.ts'

/** The profiles the page covers. Used as the routes when the host has no route discovery (older Desktop, the
 * Webapp without routing); a profile missing from a listed inventory, even an empty one, is shown as unavailable. */
export const FALLBACK_PROFILES: readonly string[] = ['default', 'ops', 'dev', 'librarian']

/** Profile routes are re-listed at most this often (`host.profileRoutes()` refreshes the profile list). */
const ROUTES_TTL_MS = 60_000

export const READ_METHODS = Object.freeze([
  'inbox.list',
  'session.active_list',
  'approval.pending',
  'runtime.describe',
  'session.transcript'
] as const)

export interface DataSource {
  loadSummary: () => Promise<SummarySource>
  loadState: () => Promise<StateSource>
  loadGateway: () => Promise<GatewaySnapshot>
  /** The opened report's full text, or null (no capability, failure, or no assistant text): show the preview. */
  loadReportText: (route: Route, sessionId: string) => Promise<string | null>
  /** The route to address a bare profile name with. A row's own `route` (the descriptor it was read through) wins:
   * two connections may register the same profile name. */
  routeFor: (profile: Route) => Route
  /** Feed gateway events: a clarify.request remembers the question for its session; *.settled forgets it. */
  noteEvent: (type: string, event: { session_id?: string; payload?: unknown }) => void
}

/** A route's identity (connectionId, profile): two connections may register the same profile name. */
function routeKey(route: Route): string {
  return JSON.stringify([routeConnection(route), routeName(route)])
}

export function createDataSource(opts: {
  host: HostLike
  rest: RestLike
  /** Epoch milliseconds (injectable for tests). */
  clock?: () => number
}): DataSource {
  const { host, rest } = opts
  const clock = opts.clock ?? (() => Date.now())
  const nowSec = () => Math.floor(clock() / 1000)

  let routes: Route[] = []
  let routesAt = Number.NEGATIVE_INFINITY
  const lastGood = new Map<string, number>()
  /** Last good read per profile name, for a required profile whose route has since disappeared. */
  const lastGoodByName = new Map<string, number>()
  let summaryLastGood: number | null = null
  let kanbanLastGood: number | null = null
  const clarify = new Map<string, ClarifyRequestEvent>()
  const describe = new Map<string, Promise<boolean>>()

  async function listRoutes(): Promise<Route[]> {
    if (clock() - routesAt < ROUTES_TTL_MS) return routes
    // null = no route discovery on this host; [] = an authoritative empty inventory (every profile unavailable).
    let next: Route[] | null = null
    if (typeof host.profileRoutes === 'function') {
      try {
        const got = await host.profileRoutes()
        if (Array.isArray(got)) {
          next = got.filter(
            (r): r is Route =>
              typeof r === 'string' ||
              (isRecord(r) && typeof (r as { profile?: unknown }).profile === 'string' && r.profile !== '')
          )
        }
      } catch {
        // No routing on this host: use the fallback names through requestProfile(name, ...).
      }
    }
    routes = next ?? [...FALLBACK_PROFILES]
    routesAt = clock()
    return routes
  }

  function routeFor(route: Route): Route {
    if (typeof route !== 'string') return route
    return routes.find(r => routeName(r) === route) ?? route
  }

  async function readProfile(route: Route): Promise<ProfileSnapshot> {
    const profile = routeName(route)
    const [inbox, active] = await Promise.allSettled([
      host.requestProfile<unknown>(route, 'inbox.list', { limit: 50 }),
      host.requestProfile<unknown>(route, 'session.active_list', {})
    ])
    const errors: string[] = []
    // A malformed envelope or dropped rows are a gap, never a healthy empty read; valid rows are kept.
    const inboxG = inbox.status === 'fulfilled' ? guardInboxList(inbox.value, profile) : null
    const reports = inboxG?.value ?? []
    if (inbox.status === 'rejected') errors.push(`inbox.list: ${errorText(inbox.reason)}`)
    else if (inboxG?.invalid) errors.push('inbox.list: invalid response')
    else if ((inboxG?.dropped ?? 0) > 0) errors.push(`inbox.list: ${inboxG?.dropped} invalid items`)
    const activeG = active.status === 'fulfilled' ? guardActiveList(active.value) : null
    const sessions = activeG?.value ?? []
    if (active.status === 'rejected') errors.push(`session.active_list: ${errorText(active.reason)}`)
    else if (activeG?.invalid) errors.push('session.active_list: invalid response')
    else if ((activeG?.dropped ?? 0) > 0) errors.push(`session.active_list: ${activeG?.dropped} invalid items`)

    const waiting: WaitingSession[] = await Promise.all(
      sessions
        .filter(s => s.status === 'waiting')
        .map(async session => {
          // null = unknown (failed or malformed lookup), kept apart from a confirmed empty list.
          let approvals: WaitingSession['approvals'] = null
          try {
            const g = guardApprovalPending(
              await host.requestProfile<unknown>(route, 'approval.pending', { session_id: session.id })
            )
            if (g.invalid) errors.push('approval.pending: invalid response')
            else if (g.dropped > 0) errors.push(`approval.pending: ${g.dropped} invalid items`)
            // A nonempty list with no usable row does not establish that there are no approvals.
            approvals = g.invalid || (g.value.length === 0 && g.dropped > 0) ? null : g.value
          } catch (e) {
            errors.push(`approval.pending: ${errorText(e)}`)
            approvals = null
          }
          return { profile, route, session, approvals, clarify: clarify.get(session.id) ?? null }
        })
    )
    const ok = errors.length === 0
    if (ok) {
      lastGood.set(routeKey(route), nowSec())
      lastGoodByName.set(profile, nowSec())
    }
    return {
      profile,
      ok,
      error: ok ? null : errors.join('; '),
      reports: reports.map(r => ({ ...r, route })),
      waiting,
      lastGoodAt: lastGood.get(routeKey(route)) ?? null
    }
  }

  async function capable(route: Route): Promise<boolean> {
    const profile = routeKey(route)
    let p = describe.get(profile)
    if (p === undefined) {
      p = host
        .requestProfile<unknown>(route, 'runtime.describe', {})
        .then(d => isRecord(d) && Array.isArray(d.capabilities) && d.capabilities.includes('session-transcript-v1'))
        .catch(() => {
          describe.delete(profile)
          return false
        })
      describe.set(profile, p)
    }
    return p
  }

  return {
    async loadSummary() {
      try {
        const g = guardSummary(await rest<unknown>('/summary'))
        if (g.value === null)
          return {
            ok: false,
            error: 'invalid summary',
            lastGoodAt: summaryLastGood,
            kanbanLastGoodAt: kanbanLastGood
          }
        summaryLastGood = nowSec()
        if (g.value.kanban.ok) kanbanLastGood = summaryLastGood
        return { ok: true, summary: g.value, at: summaryLastGood, kanbanLastGoodAt: kanbanLastGood }
      } catch (e) {
        return { ok: false, error: errorText(e), lastGoodAt: summaryLastGood, kanbanLastGoodAt: kanbanLastGood }
      }
    },

    async loadState() {
      try {
        const g = guardStateResponse(await rest<unknown>('/state'))
        return { ok: g.value.ok, response: g.value }
      } catch {
        return { ok: false, response: { ok: false, label: null, state: { ...EMPTY_STATE } } }
      }
    },

    async loadGateway() {
      const list = await listRoutes()
      const profiles = await Promise.all(list.map(readProfile))
      // A required profile the route inventory does not list is unavailable, not silently absent.
      const listed = new Set(list.map(routeName))
      for (const profile of FALLBACK_PROFILES) {
        if (listed.has(profile)) continue
        profiles.push({
          profile,
          ok: false,
          error: 'no route',
          reports: [],
          waiting: [],
          lastGoodAt: lastGoodByName.get(profile) ?? null
        })
      }
      return { at: nowSec(), profiles }
    },

    async loadReportText(target, sessionId) {
      await listRoutes()
      const route = routeFor(target)
      if (!(await capable(route))) return null
      try {
        const raw = await host.requestProfile<unknown>(route, 'session.transcript', {
          session_id: sessionId,
          order: 'latest',
          limit: 10
        })
        const g = guardTranscript(raw)
        return g.value === null ? null : latestAssistantText(g.value.rows, 'latest')
      } catch {
        return null
      }
    },

    routeFor,

    noteEvent(type, event) {
      const sid = event.session_id
      if (typeof sid !== 'string' || sid === '') return
      if (type === 'clarify.request') {
        const c = guardClarifyEvent(event.payload)
        if (c !== null) clarify.set(sid, c)
      } else if (type === 'clarify.settled') {
        clarify.delete(sid)
      }
    }
  }
}
