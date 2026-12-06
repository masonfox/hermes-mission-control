// Mission Control: one page (ROUTES_AREA) and one sidebar row (SIDEBAR_NAV_AREA) answering "what needs me, and is
// everything else moving?". Data comes from this plugin's backend (`ctx.rest`) and each profile's gateway
// (`host.requestProfile`), through the app's shared React Query client. Timers, listeners and events go through
// `ctx`, so disabling the plugin tears everything down.
import type { HermesPlugin, PluginContext } from '@hermes/plugin-sdk'
import { host, queryClient, ROUTES_AREA, SIDEBAR_NAV_AREA } from '@hermes/plugin-sdk'
import { guardStateResponse } from './core/guards.ts'
import { PAGE_PATH, PLUGIN_ID } from './core/ids.ts'
import { createInflight } from './core/inflight.ts'
import type { PageInput, StateSource } from './core/page-model.ts'
import { buildPage } from './core/page-model.ts'
import { navLabel } from './core/view-model.ts'
import { createActions } from './data/actions.ts'
import { KEYS, POLL } from './data/keys.ts'
import { createReconciler } from './data/reconcile.ts'
import { createDataSource } from './data/source.ts'
import { createStateWriter } from './data/state-writer.ts'
import { registerMessages } from './i18n/register.ts'
import type { MissionControl } from './ui/context.tsx'
import { MCContext } from './ui/context.tsx'
import { MissionControlPage } from './ui/page.tsx'

const NAV_ID = 'mission-control-nav'
const PAGE_ID = 'mission-control-page'

/** Gateway events that change what the page shows, and the query each one refreshes. */
const EVENT_REFRESH: Record<string, 'gateway' | 'summary'> = {
  'sessions.changed': 'gateway',
  'approval.request': 'gateway',
  'approval.settled': 'gateway',
  'clarify.request': 'gateway',
  'clarify.settled': 'gateway',
  'cron.changed': 'summary'
}

function setup(ctx: PluginContext): void {
  ctx.onDispose(registerMessages(ctx))

  const ds = createDataSource({ host, rest: ctx.rest })
  const actions = createActions({ host, rest: ctx.rest, routeFor: ds.routeFor })

  // The nav row has no badge field: the count rides in the label, re-registered under the same id when it
  // changes (the registry replaces an entry with the same id; the original disposer still removes it on unload).
  let label = ''
  const setBadge = (count: number) => {
    const next = navLabel(count, ctx.i18n.t)
    if (next === label) return
    label = next
    ctx.register({ id: NAV_ID, area: SIDEBAR_NAV_AREA, data: { path: PAGE_PATH, label: next, codicon: 'checklist' } })
  }

  let pageOpen = false
  /** Bumped on every page open: a background batch started before a visit is superseded by it. */
  let visits = 0
  const mc: MissionControl = {
    ctx,
    ds,
    actions,
    setBadge,
    setPageOpen: open => {
      if (open && !pageOpen) visits++
      pageOpen = open
    },
    inflight: createInflight(),
    reconcileSummary: createReconciler({
      // revert:false: TanStack's default restores the state from when the cancelled fetch started, which can
      // predate a summary this reconciler already published (a gate would then show pre-write controls again).
      cancel: () => queryClient.cancelQueries({ queryKey: KEYS.summary }, { revert: false }),
      load: ds.loadSummary,
      publish: value => queryClient.setQueryData(KEYS.summary, value)
    }),
    reconcileGateway: createReconciler({
      cancel: () => queryClient.cancelQueries({ queryKey: KEYS.gateway }, { revert: false }),
      load: ds.loadGateway,
      publish: value => queryClient.setQueryData(KEYS.gateway, value)
    }),
    writeState: createStateWriter({
      get: () => queryClient.getQueryData<StateSource>(KEYS.state),
      set: value => queryClient.setQueryData<StateSource>(KEYS.state, value),
      put: async op => {
        const g = guardStateResponse(await actions.putState(op)).value
        return { ok: g.ok, response: g }
      },
      refetch: () => void queryClient.invalidateQueries({ queryKey: KEYS.state, refetchType: 'all' })
    })
  }

  ctx.register({
    id: PAGE_ID,
    area: ROUTES_AREA,
    data: { path: PAGE_PATH },
    render: () => (
      <MCContext.Provider value={mc}>
        <MissionControlPage />
      </MCContext.Provider>
    )
  })
  setBadge(0)

  // Badge while the page is closed, from the shared cache as it is now (null while a source was never read; a source
  // missing from the cache falls back to `read`). An item whose resolving write is still out is not counted
  // (optimistic removal, as on the page).
  type Sources = { summary: PageInput['summary']; state: PageInput['state']; gateway: PageInput['gateway'] }
  const closedBadge = (read?: Sources): number | null => {
    const m = buildPage({
      now: Math.floor(Date.now() / 1000),
      summary: queryClient.getQueryData<Sources['summary']>(KEYS.summary) ?? read?.summary ?? null,
      state: queryClient.getQueryData<Sources['state']>(KEYS.state) ?? read?.state ?? null,
      gateway: queryClient.getQueryData<Sources['gateway']>(KEYS.gateway) ?? read?.gateway ?? null,
      lastVisitAt: null,
      filter: { bot: null, query: '' },
      t: ctx.i18n.t,
      hidden: mc.inflight.hidden()
    })
    return m.loading ? null : m.badgeCount
  }
  // A write that fails or is reconciled after the page closed changes what is hidden: recount at once rather than at
  // the next background refresh.
  ctx.onDispose(
    mc.inflight.subscribe(() => {
      if (pageOpen) return
      const count = closedBadge()
      if (count !== null) setBadge(count)
    })
  )

  // Badge while the page is closed: a slow background refresh that fills the same query cache the page reads.
  let busy = false
  // Each source is published as soon as it is read, and only while the page is still closed and nothing newer (a
  // page read or write) has replaced the cached value since this read started: a slow read never lands over newer
  // foreground data.
  async function publish<T>(key: readonly unknown[], load: () => Promise<T>): Promise<T> {
    const before = queryClient.getQueryData<T>(key)
    const value = await load()
    if (!pageOpen && queryClient.getQueryData<T>(key) === before) queryClient.setQueryData(key, value)
    return value
  }
  const background = async () => {
    if (pageOpen || busy) return
    busy = true
    const visit = visits
    try {
      const [summary, state, gateway] = await Promise.all([
        publish(KEYS.summary, ds.loadSummary),
        publish(KEYS.state, ds.loadState),
        publish(KEYS.gateway, ds.loadGateway)
      ])
      // The badge comes from the shared cache as it is now: a write that settled after the page closed may have
      // replaced a source this batch read (its value was then not published), and that newer value wins.
      const count = closedBadge({ summary, state, gateway })
      // A visit during this batch left a badge from newer data; the next closed-page refresh recomputes it.
      if (!pageOpen && visits === visit && count !== null) setBadge(count)
    } catch {
      // Loaders never throw; anything else leaves the last badge in place until the next tick.
    } finally {
      busy = false
    }
  }
  ctx.setTimeout(() => void background(), 2_000)
  ctx.setInterval(() => void background(), POLL.background)

  // Events make the page immediate when a socket is available; polling alone keeps it correct. Bursts (every chat
  // message moves sessions.changed) collapse into one refresh per query every 3 s.
  const queued = new Set<'gateway' | 'summary'>()
  for (const [type, target] of Object.entries(EVENT_REFRESH)) {
    ctx.onEvent(type, event => {
      ds.noteEvent(type, event)
      if (queued.has(target)) return
      queued.add(target)
      ctx.setTimeout(() => {
        queued.delete(target)
        void queryClient.invalidateQueries({ queryKey: KEYS[target] })
      }, 3_000)
    })
  }
}

const plugin: HermesPlugin = {
  id: PLUGIN_ID,
  name: 'Mission Control',
  description: 'What needs you, what is in flight, and the reports your bots filed, on one page.',
  defaultEnabled: false,
  register: setup
}

export default plugin
