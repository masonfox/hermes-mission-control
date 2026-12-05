// A stand-in for `@hermes/plugin-sdk`, enough to render the real desktop/plugin.js in a plain browser tab.
// Every member the bundle imports is here: host, queryClient, useQuery, useValue, usePluginI18n, the two area
// constants and the UI kit (Button, Codicon, DropdownMenu*, Kbd, SearchField, StatusDot, Textarea).
// UI kit pieces are plain HTML styled only with the same var(--ui-*) theme variables the app defines.
import {
  Children,
  cloneElement,
  createContext,
  createElement as h,
  isValidElement,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { scenario } from './fixtures.js'

export const ROUTES_AREA = 'routes'
export const SIDEBAR_NAV_AREA = 'sidebar.nav'

const params = new URLSearchParams(location.search)
// ?w=phone is the 400 px pane of design frame 5; ?w=mobile is a 390 px phone (iPhone width). Both are narrow.
const WIDTHS = { phone: 400, mobile: 390, m360: 360, m430: 430, l844: 844 }
const PANE_WIDTH = WIDTHS[params.get('w')] ?? 1100
const NARROW = PANE_WIDTH !== 1100
const SCENARIO = params.get('scenario') ?? 'busy'
const NOW = Math.floor(Date.now() / 1000)
// live-fallback reads the block-event-3061 ask from the committed parser fixture (served by serve.mjs) instead of a copy.
const liveAskReason =
  SCENARIO === 'live-fallback'
    ? await fetch('/fixtures/ask-block/t_4853ea09.reason.txt').then(r => (r.ok ? r.text() : null))
    : null
export const data = scenario(SCENARIO, NOW, { liveAskReason })

// ── Toasts ──
const toastListeners = new Set()
export function onToast(fn) {
  toastListeners.add(fn)
  return () => toastListeners.delete(fn)
}

// ── Atoms (nanostores-like: subscribe calls back at once) ──
function atom(value) {
  const listeners = new Set()
  return {
    get: () => value,
    set: v => {
      value = v
      for (const l of listeners) l(v)
    },
    subscribe: fn => {
      listeners.add(fn)
      fn(value)
      return () => listeners.delete(fn)
    }
  }
}

export function useValue(a) {
  return useSyncExternalStore(a.subscribe, a.get)
}

// ── Gateway fixture ──
const ROUTES = ['default', 'ops', 'dev', 'librarian'].map(p => ({
  profile: p,
  targetProfile: p,
  connectionId: 'harness',
  mode: 'local'
}))

const delay = ms => new Promise(r => setTimeout(r, ms))
const TRANSCRIPT_MODE = params.get('transcript')
// ?delay=<ms>: every gateway and backend read takes that much longer (shows the loading states).
const LOAD_DELAY = Number(params.get('delay') ?? 0)

async function gateway(profile, method, p = {}) {
  await delay(40 + Math.random() * 80 + (method === 'session.transcript' ? 0 : LOAD_DELAY))
  if (data.downProfiles.includes(profile)) throw new Error(`${profile} gateway unreachable`)
  switch (method) {
    case 'inbox.list': {
      const items = data.inbox[profile] ?? []
      return { items, unread_count: items.filter(i => i.unread).length }
    }
    case 'session.active_list':
      return { sessions: data.sessions[profile] ?? [] }
    case 'approval.pending':
      return { approvals: data.approvals[p.session_id] ?? [] }
    case 'runtime.describe':
      return { capabilities: ['session-transcript-v1', 'clarify-batch-v1'] }
    case 'session.transcript': {
      // ?transcript=none: the gateway cannot return the full text (preview-only); ?transcript=slow: it takes 6 s.
      if (TRANSCRIPT_MODE === 'none') throw new Error('method not found')
      if (TRANSCRIPT_MODE === 'slow') await delay(6000)
      const item = (data.inbox[profile] ?? []).find(i => i.session_id === p.session_id)
      const text = data.transcripts[p.session_id] ?? item?.preview ?? ''
      return {
        session_id: p.session_id,
        rows: [
          { role: 'assistant', text, row_kind: 'message' },
          { role: 'user', text: '(cron prompt)', row_kind: 'message' }
        ],
        next_cursor: null
      }
    }
    case 'inbox.read': {
      const item = (data.inbox[profile] ?? []).find(i => i.session_id === p.session_id)
      if (item) item.unread = !p.read
      console.info('[harness] WRITE inbox.read', profile, p)
      return { session_id: p.session_id, unread: !p.read }
    }
    case 'approval.respond': {
      console.info('[harness] WRITE approval.respond', profile, p)
      delete data.approvals[p.session_id]
      const s = (data.sessions[profile] ?? []).find(x => x.id === p.session_id)
      if (s) s.status = 'working'
      return { status: 'resolved', prompt_id: p.prompt_id }
    }
    case 'prompt.submit':
      console.info('[harness] WRITE prompt.submit', profile, p)
      return { admission_id: 'adm_1', status: 'queued' }
    default:
      console.warn('[harness] unexpected gateway method', method, profile, p)
      throw new Error(`method not found: ${method}`)
  }
}

export const host = {
  state: {
    gateway: atom('open'),
    profile: atom('default'),
    viewport: atom({ width: PANE_WIDTH, height: 900, narrow: NARROW })
  },
  // The Mission Control path (the Reports deep link) really changes the hash, like the host router; others only log.
  navigate: path => {
    if (path.startsWith('/mission-control')) location.hash = path
    else console.info('[harness] navigate', path)
  },
  notify: input => {
    console.info(`[harness] notify ${input.kind}:`, input.message)
    for (const l of toastListeners) l(input)
    return String(Math.random())
  },
  openSession: async (id, options) => {
    console.info('[harness] openSession', id, options)
  },
  request: (method, p) => gateway('default', method, p),
  profileRoutes: async () => ROUTES,
  requestProfile: (route, method, p, _timeout, options) => {
    const profile = typeof route === 'string' ? route : route.profile
    if (options) console.info('[harness] requestProfile options', method, options)
    return gateway(profile, method, p)
  }
}

// ── Backend fixture (ctx.rest) ──
function applyState(op) {
  const s = data.state.state
  if (op.op === 'snooze') s.snoozes = [...s.snoozes.filter(x => x.key !== op.key), { key: op.key, until: op.until }]
  if (op.op === 'unsnooze') s.snoozes = s.snoozes.filter(x => x.key !== op.key)
  if (op.op === 'archive' && !s.archived.includes(op.key)) s.archived = [...s.archived, op.key]
  if (op.op === 'unarchive') s.archived = s.archived.filter(k => k !== op.key)
  if (op.op === 'set_last_visit') s.last_visit_at = op.at
  data.state = { ok: true, label: null, state: s }
}

export async function rest(path, opts = {}) {
  await delay(30 + Math.random() * 60 + LOAD_DELAY)
  const method = opts.method ?? 'GET'
  if (method === 'GET' && path === '/summary') return structuredClone(data.summary)
  if (method === 'GET' && path === '/state') return structuredClone(data.state)
  console.info(`[harness] WRITE ${method} ${path}`, opts.body)
  if (method === 'PUT' && path === '/state') {
    applyState(opts.body)
    return structuredClone(data.state)
  }
  const m = /^\/cards\/([^/]+)\/(answer|reply|review)$/.exec(path)
  if (method === 'POST' && m) {
    const id = decodeURIComponent(m[1])
    if (m[2] !== 'reply') data.summary.kanban.cards = data.summary.kanban.cards.filter(c => c.id !== id)
    return { ok: true, card: { id, status: m[2] === 'reply' ? 'blocked' : 'done' } }
  }
  throw new Error(`404 ${method} ${path}`)
}

// ── i18n ──
let bundle = {}
function lookup(key) {
  let cur = bundle
  for (const part of key.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = cur[part]
  }
  return cur
}
export function translate(key, ...args) {
  const v = lookup(key)
  if (typeof v === 'string') return v
  if (typeof v === 'function') return String(v(...args))
  return key
}
export const i18n = {
  register: bundles => {
    bundle = bundles.en ?? {}
    return () => {
      bundle = {}
    }
  },
  t: translate,
  onLocaleChange: () => () => undefined
}
export function usePluginI18n() {
  return translate
}

// ── A tiny React Query: one cache, fetch on mount, refetchInterval, invalidate ──
const cache = new Map()
const keyOf = k => JSON.stringify(k)

function entry(k) {
  const id = keyOf(k)
  let e = cache.get(id)
  if (!e) {
    e = {
      key: k,
      data: undefined,
      error: null,
      updatedAt: 0,
      fetching: false,
      fn: null,
      listeners: new Set(),
      version: 0
    }
    cache.set(id, e)
  }
  return e
}

function notify(e) {
  e.version++
  for (const l of e.listeners) l()
}

async function run(e) {
  if (!e.fn || e.fetching) return
  e.fetching = true
  notify(e)
  try {
    e.data = await e.fn()
    e.error = null
    e.updatedAt = Date.now()
  } catch (err) {
    e.error = err
  } finally {
    e.fetching = false
    notify(e)
  }
}

const startsWith = (key, prefix) => prefix.every((p, i) => keyOf(p) === keyOf(key[i]))

export const queryClient = {
  getQueryData: k => cache.get(keyOf(k))?.data,
  setQueryData: (k, updater) => {
    const e = entry(k)
    e.data = typeof updater === 'function' ? updater(e.data) : updater
    e.updatedAt = Date.now()
    notify(e)
    return e.data
  },
  invalidateQueries: async (filter = {}) => {
    const prefix = filter.queryKey ?? []
    await Promise.all(
      [...cache.values()].filter(e => startsWith(e.key, prefix) && e.listeners.size > 0).map(e => run(e))
    )
  }
}
export function useQueryClient() {
  return queryClient
}

export function useQuery(options) {
  const e = entry(options.queryKey)
  e.fn = options.queryFn
  const enabled = options.enabled !== false
  useSyncExternalStore(
    cb => {
      e.listeners.add(cb)
      return () => e.listeners.delete(cb)
    },
    () => e.version
  )
  const id = keyOf(options.queryKey)
  const stale = options.staleTime ?? 0
  const interval = options.refetchInterval
  useEffect(() => {
    if (!enabled) return
    const cur = entry(options.queryKey)
    if (cur.data === undefined || Date.now() - cur.updatedAt > stale) void run(cur)
    if (typeof interval !== 'number' || interval <= 0) return
    const t = setInterval(() => void run(entry(options.queryKey)), interval)
    return () => clearInterval(t)
  }, [id, enabled, interval, stale])
  return {
    data: e.data,
    error: e.error,
    isLoading: e.data === undefined && (e.fetching || enabled),
    isFetching: e.fetching,
    isError: e.error !== null,
    dataUpdatedAt: e.updatedAt,
    refetch: () => run(e)
  }
}

// ── UI kit ──
const BUTTON = {
  // Text on the accent fill: the surface colour. --ui-base is the INK in the host (the same mix-up fixed for the run
  // rail in #16), which gave peach on blue at 1.82:1. The real kit pairs bg-primary with text-primary-foreground.
  default: { background: 'var(--ui-accent)', color: 'var(--ui-bg-chrome)', border: '1px solid var(--ui-accent)' },
  outline: {
    background: 'transparent',
    color: 'var(--ui-text-primary)',
    border: '1px solid var(--ui-stroke-secondary)'
  },
  secondary: {
    background: 'var(--ui-bg-quaternary)',
    color: 'var(--ui-text-primary)',
    border: '1px solid transparent'
  },
  ghost: { background: 'transparent', color: 'var(--ui-text-secondary)', border: '1px solid transparent' },
  text: { background: 'transparent', color: 'var(--ui-accent)', border: '1px solid transparent', padding: '2px 0' },
  destructive: { background: 'var(--ui-red)', color: 'var(--ui-bg-chrome)', border: '1px solid var(--ui-red)' }
}

export function Button({ variant = 'default', size = 'default', loading, style, disabled, children, ...props }) {
  const pad = size === 'sm' ? '3px 9px' : size === 'xs' ? '1px 6px' : '6px 12px'
  return h(
    'button',
    {
      type: 'button',
      'data-variant': variant,
      disabled: disabled || loading,
      ...props,
      style: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: pad,
        borderRadius: 5,
        font: 'inherit',
        fontSize: 12,
        fontWeight: 500,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.45 : 1,
        ...(BUTTON[variant] ?? BUTTON.default),
        ...style
      }
    },
    children
  )
}

const GLYPHS = {
  'chevron-right': '›',
  'chevron-down': '▾',
  check: '✓',
  clock: '◷',
  'debug-disconnect': '⊘',
  checklist: '☑',
  pulse: '∿',
  inbox: '▤',
  mail: '✉',
  'kebab-vertical': '⋮',
  warning: '⚠'
}
export function Codicon({ name, size, spinning, style, ...props }) {
  return h(
    'i',
    {
      'aria-hidden': true,
      'data-codicon': name,
      ...props,
      style: {
        display: 'inline-block',
        fontStyle: 'normal',
        lineHeight: 1,
        width: '1em',
        textAlign: 'center',
        fontSize: size ?? 14,
        ...style
      }
    },
    GLYPHS[name] ?? '•'
  )
}

const TONES = {
  good: 'var(--ui-green)',
  muted: 'var(--ui-text-quaternary)',
  warn: 'var(--ui-yellow)',
  bad: 'var(--ui-red)'
}
export function StatusDot({ tone, style, ...props }) {
  return h('span', {
    'data-tone': tone,
    ...props,
    style: { display: 'inline-block', width: 6, height: 6, borderRadius: 999, background: TONES[tone], ...style }
  })
}

export function Kbd({ children, style, ...props }) {
  return h(
    'kbd',
    {
      ...props,
      style: {
        fontFamily: 'inherit',
        fontSize: 10,
        padding: '0 4px',
        borderRadius: 3,
        border: '1px solid var(--ui-stroke-secondary)',
        color: 'var(--ui-text-secondary)',
        ...style
      }
    },
    children
  )
}

export function SearchField({ placeholder, value, onChange, onClear }) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        borderBottom: '1px solid var(--ui-stroke-tertiary)',
        padding: '2px 2px'
      }
    },
    h('span', { style: { color: 'var(--ui-text-tertiary)' } }, '⌕'),
    h('input', {
      value,
      placeholder,
      onChange: e => onChange(e.target.value),
      style: {
        flex: '1 1 auto',
        minWidth: 0,
        background: 'transparent',
        border: 'none',
        outline: 'none',
        color: 'var(--ui-text-primary)',
        font: 'inherit',
        fontSize: 12
      }
    }),
    value && onClear
      ? h(
          'button',
          {
            type: 'button',
            onClick: onClear,
            'aria-label': 'Clear',
            style: { background: 'none', border: 'none', color: 'var(--ui-text-tertiary)', cursor: 'pointer' }
          },
          '×'
        )
      : null
  )
}

// Same chrome as the real kit: Hermes' shared `desktop-input-chrome` class (rules copied into harness.css from
// v0.23.6 styles.css) plus the controlVariants utilities as `harness-control`. No border colour of its own, so the
// harness shows what the app shows (a 4% / 7% alpha border on a transparent field).
export function Textarea({ className, style, ...props }) {
  return h('textarea', {
    autoCapitalize: 'off',
    autoComplete: 'off',
    autoCorrect: 'off',
    spellCheck: false,
    'data-slot': 'textarea',
    ...props,
    className: ['desktop-input-chrome', 'harness-control', className].filter(Boolean).join(' '),
    style
  })
}

// DropdownMenu: a simple popover (controlled via open/onOpenChange, or uncontrolled).
const MenuCtx = createContext(null)

export function DropdownMenu({ open, onOpenChange, children }) {
  const [inner, setInner] = useState(false)
  const isOpen = open ?? inner
  const setOpen = v => {
    if (open === undefined) setInner(v)
    onOpenChange?.(v)
  }
  const ref = useRef(null)
  useEffect(() => {
    if (!isOpen) return
    const away = e => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    const esc = e => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  })
  return h(
    MenuCtx.Provider,
    { value: { open: isOpen, setOpen } },
    h('span', { ref, style: { position: 'relative', display: 'inline-block' } }, children)
  )
}

export function DropdownMenuTrigger({ asChild, children }) {
  const m = useContext(MenuCtx)
  const toggle = e => {
    e.stopPropagation()
    m.setOpen(!m.open)
  }
  if (asChild && isValidElement(children)) return cloneElement(Children.only(children), { onClick: toggle })
  return h('button', { type: 'button', onClick: toggle }, children)
}

export function DropdownMenuContent({ align = 'start', children, style }) {
  const m = useContext(MenuCtx)
  if (!m.open) return null
  return h(
    'div',
    {
      role: 'menu',
      style: {
        position: 'absolute',
        top: '100%',
        [align === 'end' ? 'right' : 'left']: 0,
        zIndex: 20,
        minWidth: 180,
        marginTop: 4,
        padding: 4,
        background: 'var(--ui-bg-elevated)',
        border: '1px solid var(--ui-stroke-secondary)',
        borderRadius: 6,
        boxShadow: '0 6px 20px var(--ui-shadow)',
        ...style
      }
    },
    children
  )
}

export function DropdownMenuItem({ children, disabled, onSelect, title }) {
  const m = useContext(MenuCtx)
  const [hover, setHover] = useState(false)
  return h(
    'div',
    {
      role: 'menuitem',
      title,
      tabIndex: -1,
      onMouseEnter: () => setHover(true),
      onMouseLeave: () => setHover(false),
      onClick: e => {
        e.stopPropagation()
        if (disabled) return
        onSelect?.(e.nativeEvent)
        m.setOpen(false)
      },
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '4px 10px',
        fontSize: 12,
        borderRadius: 4,
        cursor: 'pointer',
        color: 'var(--ui-text-primary)',
        background: hover ? 'var(--ui-row-hover-background)' : 'transparent',
        opacity: disabled ? 0.5 : 1
      }
    },
    children
  )
}

export function DropdownMenuSeparator() {
  return h('div', { role: 'separator', style: { height: 1, margin: '4px 0', background: 'var(--ui-stroke-tertiary)' } })
}
