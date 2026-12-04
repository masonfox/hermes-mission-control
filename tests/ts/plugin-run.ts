// Runs the real plugin entry point (src/plugin.tsx: register, the background badge refresh, the event wiring and the
// ROUTES_AREA page) in node. esbuild bundles it with `@hermes/plugin-sdk`, `react` and `react/jsx-runtime` replaced
// by the fakes in tests/ts/fakes/, into a file under the system temp dir. Timers are manual (`advance`). Not a test
// file itself.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { HermesPlugin } from '@hermes/plugin-sdk'
import { build } from 'esbuild'
import type { FakeGlobal, FakeQueryClient } from './fakes/sdk.ts'

type FakeReact = typeof import('./fakes/react.ts')

interface Bundle {
  default: HermesPlugin
  R: FakeReact
}

let bundle: Promise<Bundle> | null = null

async function loadBundle(): Promise<Bundle> {
  const fakes = resolve('tests/ts/fakes')
  const alias: Record<string, string> = {
    '@hermes/plugin-sdk': join(fakes, 'sdk.ts'),
    react: join(fakes, 'react.ts'),
    'react/jsx-runtime': join(fakes, 'jsx-runtime.ts')
  }
  const out = await build({
    stdin: {
      contents: "export { default } from './src/plugin.tsx'\nexport * as R from './tests/ts/fakes/react.ts'\n",
      resolveDir: resolve('.'),
      loader: 'ts',
      sourcefile: 'plugin-run-entry.ts'
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'fakes',
        setup(b) {
          b.onResolve({ filter: /^(@hermes\/plugin-sdk|react|react\/jsx-runtime)$/ }, a => ({
            path: alias[a.path] as string
          }))
        }
      }
    ]
  })
  const dir = mkdtempSync(join(tmpdir(), 'mc-plugin-run-'))
  const file = join(dir, 'plugin.mjs')
  writeFileSync(file, out.outputFiles[0]?.text ?? '')
  try {
    return (await import(pathToFileURL(file).href)) as Bundle
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export interface Call {
  kind: 'rpc' | 'rest'
  name: string
  params?: unknown
}

export interface Contribution {
  id: string
  area: string
  data?: Record<string, unknown>
  render?: () => unknown
}

export interface FakeHostOptions {
  requestProfile: (route: unknown, method: string, params?: Record<string, unknown>) => Promise<unknown>
  rest: (path: string, opts?: { method?: string; body?: unknown }) => Promise<unknown>
  profileRoutes?: () => Promise<unknown[]>
  /** The host viewport reports narrow (phone width, 390 px) instead of a 1200 px desktop pane. */
  narrow?: boolean
}

function idOf(key: readonly unknown[]): string {
  return JSON.stringify(key)
}

function createQueryClient() {
  const data = new Map<string, unknown>()
  const writes: { key: string; value: unknown }[] = []
  const observers = new Set<{ key: readonly unknown[]; fn: () => Promise<unknown>; notify: () => void }>()
  // Like React Query's cache, a query keeps its queryFn after its last observer unmounts (an inactive query).
  const known = new Map<string, { key: readonly unknown[]; fn: () => Promise<unknown> }>()
  const running = new Map<string, Promise<void>>()
  // Bumped by cancelQueries: a fetch started under an older generation never lands (React Query's cancellation).
  const generation = new Map<string, number>()
  // Cache value when each running fetch started: TanStack's default cancel (revert: true) restores it.
  const startData = new Map<string, unknown>()
  const cancels: { filter: unknown; options: { revert?: boolean } | undefined }[] = []
  const notify = (id: string) => {
    for (const o of observers) if (idOf(o.key) === id) o.notify()
  }
  const fetch = (key: readonly unknown[], fn: () => Promise<unknown>): Promise<void> => {
    const id = idOf(key)
    const current = running.get(id)
    if (current !== undefined) return current
    const gen = generation.get(id) ?? 0
    startData.set(id, data.get(id))
    const p = fn().then(
      v => {
        if ((generation.get(id) ?? 0) !== gen) return
        running.delete(id)
        qc.setQueryData(key, v)
      },
      () => {
        if ((generation.get(id) ?? 0) === gen) running.delete(id)
      }
    )
    running.set(id, p)
    return p
  }
  const qc: FakeQueryClient & { writes: typeof writes; cancels: typeof cancels } = {
    writes,
    cancels,
    // Refetches the matching active queries (and inactive ones with refetchType 'all') and resolves when they settle.
    invalidateQueries: async filter => {
      const prefix = filter === undefined ? '' : idOf(filter.queryKey).slice(0, -1)
      const active = new Set([...observers].map(o => idOf(o.key)))
      const targets = [...known.entries()].filter(
        ([id]) => id.startsWith(prefix) && (filter?.refetchType === 'all' || active.has(id))
      )
      await Promise.all(targets.map(([, q]) => fetch(q.key, q.fn)))
    },
    cancelQueries: async (filter, options) => {
      cancels.push({ filter, options })
      const prefix = filter === undefined ? '' : idOf(filter.queryKey).slice(0, -1)
      for (const id of [...running.keys()]) {
        if (!id.startsWith(prefix)) continue
        generation.set(id, (generation.get(id) ?? 0) + 1)
        running.delete(id)
        if (options?.revert !== false) {
          data.set(id, startData.get(id))
          notify(id)
        }
      }
    },
    getQueryData: <T>(key: readonly unknown[]) => data.get(idOf(key)) as T | undefined,
    setQueryData: <T>(key: readonly unknown[], updater: T | ((old: T | undefined) => T)) => {
      const id = idOf(key)
      const old = data.get(id) as T | undefined
      const value = typeof updater === 'function' ? (updater as (o: T | undefined) => T)(old) : updater
      data.set(id, value)
      writes.push({ key: id, value })
      notify(id)
      return value
    },
    observe: (key, fn, n) => {
      const o = { key, fn, notify: n }
      observers.add(o)
      known.set(idOf(key), { key, fn })
      void fetch(key, fn)
      return () => observers.delete(o)
    }
  }
  return qc
}

/** Registers the real plugin against a fake PluginContext and SDK. */
export async function runPlugin(opts: FakeHostOptions) {
  bundle ??= loadBundle()
  const { default: plugin, R } = await bundle

  const calls: Call[] = []
  const toasts: string[] = []
  const queryClient = createQueryClient()
  const fake: FakeGlobal = {
    queryClient,
    host: {
      state: {
        viewport: {
          get: () =>
            opts.narrow === true
              ? { width: 390, height: 844, narrow: true }
              : { width: 1200, height: 800, narrow: false },
          subscribe: () => () => undefined
        },
        gateway: { get: () => 'local', subscribe: () => () => undefined },
        profile: { get: () => 'default', subscribe: () => () => undefined }
      },
      navigate: (path: string) => {
        calls.push({ kind: 'rpc', name: 'navigate', params: path })
      },
      notify: (n: { message: string }) => {
        toasts.push(n.message)
        return 'toast'
      },
      openSession: async () => undefined,
      request: async () => {
        throw new Error('raw host.request is not used')
      },
      ...(opts.profileRoutes === undefined
        ? {}
        : {
            profileRoutes: async () => {
              calls.push({ kind: 'rpc', name: 'profileRoutes' })
              return (opts.profileRoutes as () => Promise<unknown[]>)()
            }
          }),
      requestProfile: (route: unknown, method: string, params?: Record<string, unknown>) => {
        calls.push({ kind: 'rpc', name: method, params })
        return opts.requestProfile(route, method, params)
      }
    }
  }
  ;(globalThis as unknown as { __mcFake: FakeGlobal }).__mcFake = fake

  const g = globalThis as unknown as Record<string, unknown>
  const doc = new EventTarget() as EventTarget & { visibilityState: string }
  doc.visibilityState = 'visible'
  g.document = doc
  g.window = new EventTarget()
  g.HTMLElement ??= class {}

  let clock = 0
  let seq = 0
  const timers = new Map<number, { at: number; fn: () => void; every: number | null }>()
  const listeners: (() => void)[] = []
  const contributions = new Map<string, Contribution>()
  const events = new Map<string, ((e: unknown) => void)[]>()
  const rest = async <T>(path: string, o?: { method?: string; body?: unknown }): Promise<T> => {
    calls.push({ kind: 'rest', name: `${o?.method ?? 'GET'} ${path}`, params: o?.body })
    return (await opts.rest(path, o)) as T
  }
  const ctx = {
    source: 'test',
    register: (c: Contribution) => {
      contributions.set(c.id, c)
      return () => contributions.delete(c.id)
    },
    registerMany: (cs: Contribution[]) => {
      for (const c of cs) contributions.set(c.id, c)
      return () => undefined
    },
    rest,
    onEvent: (type: string, fn: (e: unknown) => void) => {
      events.set(type, [...(events.get(type) ?? []), fn])
      return () => undefined
    },
    onDispose: () => undefined,
    setTimeout: (fn: () => void, ms: number) => {
      const id = ++seq
      timers.set(id, { at: clock + ms, fn, every: null })
      return () => timers.delete(id)
    },
    setInterval: (fn: () => void, ms: number) => {
      const id = ++seq
      timers.set(id, { at: clock + ms, fn, every: ms })
      return () => timers.delete(id)
    },
    addEventListener: (target: EventTarget, type: string, fn: EventListener, o?: AddEventListenerOptions | boolean) => {
      target.addEventListener(type, fn, o)
      const off = () => target.removeEventListener(type, fn, o)
      listeners.push(off)
      return off
    },
    storage: { get: (_k: string, f: unknown) => f, set: () => undefined, remove: () => undefined },
    i18n: {
      register: () => () => undefined,
      t: (k: string, ...args: unknown[]) => (args.length === 0 ? k : `${k}:${args.join(',')}`),
      onLocaleChange: () => () => undefined
    }
  }
  plugin.register(ctx as never)

  const flush = async () => {
    for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r))
  }

  return {
    calls,
    toasts,
    queryClient,
    contributions,
    R,
    flush,
    /** Moves the manual clock forward, firing due timers in order. */
    async advance(ms: number) {
      const end = clock + ms
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (due === undefined) break
        const [id, t] = due
        clock = t.at
        if (t.every === null) timers.delete(id)
        else t.at += t.every
        t.fn()
        await flush()
      }
      clock = end
    },
    emit(type: string, event: unknown) {
      for (const fn of events.get(type) ?? []) fn(event)
    },
    /** The MissionControl object the page receives (from the route's Provider element). */
    mc() {
      const el = contributions.get('mission-control-page')?.render?.() as { props: { value: unknown } }
      return el.props.value as {
        setPageOpen: (open: boolean) => void
        setBadge: (count: number) => void
        reconcileSummary: () => Promise<void>
      }
    },
    /** Mounts the registered page with the fake React runtime. */
    mountPage() {
      const route = [...contributions.values()].find(c => c.area === 'routes')
      if (route?.render === undefined) throw new Error('no page registered')
      return R.mount(route.render())
    },
    navLabel: () => [...contributions.values()].find(c => c.area === 'sidebar.nav')?.data?.label
  }
}

/** A promise with its resolver, for holding a fake response. */
export function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>(r => {
    resolve = r
  })
  return { promise, resolve }
}
