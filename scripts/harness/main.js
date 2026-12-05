// Harness entry: registers the real desktop/plugin.js against a fake PluginContext, renders its ROUTES_AREA page
// with react-dom, and mirrors its SIDEBAR_NAV_AREA label in a fake sidebar so the count badge is visible.
import { createElement as h, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import plugin from '/desktop/plugin.js'
import { i18n, onToast, ROUTES_AREA, rest, SIDEBAR_NAV_AREA } from './sdk-stub.js'

const params = new URLSearchParams(location.search)
document.documentElement.dataset.theme = params.get('theme') ?? 'dark'
// ?w=phone: the 400 px pane of design frame 5; ?w=mobile: a 390 px phone. Anything else: the 1100 px desktop pane.
const paneWidth = { phone: 400, mobile: 390, m360: 360, m430: 430, l844: 844 }[params.get('w')] ?? 1100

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

// ?titlebar=1: a stand-in for the Hermes host's fixed titlebar tool clusters on a touch phone. In the app they are
// `fixed z-70` (above the plugin's z-50 viewer scrim), 24 px controls with ~14 px icons, a left cluster (sidebar
// toggle with the unread badge) and a right cluster (settings, layout, swap, panel toggle), inside a 44 px band
// (apps/desktop/src/app/shell/titlebar.ts: touch titlebar 44 px, tool cluster class `fixed z-70 ...`). The pane is a
// transformed box, so `fixed` is relative to it. The plugin cannot restyle these; it must keep clear of the band.
function HostTitlebar() {
  const btn = (label, extra) =>
    h('span', { key: label, className: 'host-tool', 'aria-hidden': 'true', style: extra }, label)
  return h(
    'div',
    { className: 'host-titlebar', 'aria-hidden': 'true' },
    h(
      'div',
      { className: 'host-cluster', style: { left: 14 } },
      h('span', { className: 'host-tool' }, '▥', h('span', { className: 'host-badge' }, '3'))
    ),
    h('div', { className: 'host-cluster', style: { right: 12 } }, ...['⚙', '▤', '⇄', '◫'].map(g => btn(g)))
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
      { className: 'pane', style: { width: paneWidth } },
      route ? route.render() : h('p', null, 'No ROUTES_AREA contribution registered.'),
      params.get('titlebar') === '1' ? h(HostTitlebar) : null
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

// ?open=<card id> expands that Needs-you item by clicking it (the deepest element whose text contains the id, so the
// click bubbles to the row head's own handler), once the item has rendered. It does not depend on row order or on
// keyboard handling. When everything requested by ?open= and ?keys= has run, <html data-harness-ready="1"> is set, which
// scripts/visual/capture.mjs and contrast.mjs wait for.
function deepestWithText(text) {
  const main = document.querySelector('.pane main') ?? document.querySelector('.pane')
  if (!main) return null
  let found = null
  const walk = el => {
    if (!el.textContent?.includes(text)) return
    found = el
    for (const child of el.children) walk(child)
  }
  walk(main)
  return found
}

const open = params.get('open')
const keysDone = 1500 + keys.length * 250
async function settle() {
  if (open) {
    const until = Date.now() + 8000
    let el = deepestWithText(open)
    while (el === null && Date.now() < until) {
      await new Promise(r => setTimeout(r, 100))
      el = deepestWithText(open)
    }
    if (el === null) console.error(`[harness] ?open=${open}: no item with that id rendered`)
    else el.click()
  }
  await new Promise(r => setTimeout(r, Math.max(0, keysDone - performance.now()) + 400))
  document.documentElement.dataset.harnessReady = '1'
}
void settle()
