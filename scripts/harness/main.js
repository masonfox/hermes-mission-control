// Harness entry: registers the real desktop/plugin.js against a fake PluginContext, renders its ROUTES_AREA page
// with react-dom, and mirrors its SIDEBAR_NAV_AREA label in a fake sidebar so the count badge is visible.
import { createElement as h, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import plugin from '/desktop/plugin.js'
import { i18n, onToast, ROUTES_AREA, rest, SIDEBAR_NAV_AREA } from './sdk-stub.js'

const params = new URLSearchParams(location.search)
document.documentElement.dataset.theme = params.get('theme') ?? 'dark'
const narrow = params.get('w') === 'phone'

// ── Fake PluginContext ──
const contributions = new Map()
const navListeners = new Set()
const disposers = []
const track = fn => {
  disposers.push(fn)
  return fn
}
const ctx = {
  source: 'harness',
  register: c => {
    contributions.set(c.id, c)
    if (c.area === SIDEBAR_NAV_AREA) for (const l of navListeners) l()
    return track(() => contributions.delete(c.id))
  },
  registerMany: cs => {
    const offs = cs.map(c => ctx.register(c))
    return () => {
      for (const off of offs) off()
    }
  },
  rest,
  onEvent: () => track(() => undefined),
  onDispose: fn => void track(fn),
  setTimeout: (fn, ms) => {
    const id = setTimeout(fn, ms)
    return track(() => clearTimeout(id))
  },
  setInterval: (fn, ms) => {
    const id = setInterval(fn, ms)
    return track(() => clearInterval(id))
  },
  addEventListener: (target, type, listener, options) => {
    target.addEventListener(type, listener, options)
    return track(() => target.removeEventListener(type, listener, options))
  },
  storage: { get: (_k, fallback) => fallback, set: () => undefined, remove: () => undefined },
  i18n
}

plugin.register(ctx)
console.info('[harness] registered', plugin.id, 'defaultEnabled =', plugin.defaultEnabled)

const byArea = area => [...contributions.values()].filter(c => c.area === area)

function Sidebar() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const l = () => setTick(n => n + 1)
    navListeners.add(l)
    return () => navListeners.delete(l)
  }, [])
  const rows = [
    { label: 'New chat' },
    { label: 'Inbox' },
    ...byArea(SIDEBAR_NAV_AREA).map(c => ({ ...c.data, active: true }))
  ]
  return h(
    'nav',
    { className: 'sidebar' },
    rows.map(r =>
      h('div', { key: r.label, className: r.active ? 'nav-row active' : 'nav-row', 'data-nav-label': r.label }, r.label)
    )
  )
}

function Toasts() {
  const [list, setList] = useState([])
  useEffect(
    () =>
      onToast(t => {
        const id = Math.random()
        setList(l => [...l, { ...t, id }])
        setTimeout(() => setList(l => l.filter(x => x.id !== id)), 4000)
      }),
    []
  )
  return h(
    'div',
    { className: 'toasts' },
    list.map(t => h('div', { key: t.id, className: `toast toast-${t.kind}` }, t.message))
  )
}

function App() {
  const route = byArea(ROUTES_AREA)[0]
  return h(
    'div',
    { className: 'shell' },
    h(Sidebar),
    h(
      'div',
      { className: 'pane', style: { width: narrow ? 400 : 1100 } },
      route ? route.render() : h('p', null, 'No ROUTES_AREA contribution registered.')
    ),
    h(Toasts)
  )
}

createRoot(document.getElementById('root')).render(h(App))

// ?keys=j,j,Enter replays key presses at the focused element after load (for headless screenshots of the focus and
// expanded treatments). Each key goes to document.activeElement, as a real key press would.
const keys = (params.get('keys') ?? '').split(',').filter(k => k !== '')
if (keys.length > 0) {
  let at = 1500
  for (const key of keys) {
    setTimeout(() => {
      const target = document.activeElement ?? document.body
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }, at)
    at += 250
  }
}
