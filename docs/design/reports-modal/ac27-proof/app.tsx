// AC27 proof app. Mirrors the host's cold-load path for a disk-plugin route:
//  - react-router 8.4.0 HashRouter (same as apps/desktop/src/main.tsx)
//  - Routes table in the same order as app/contrib/surfaces.tsx: index, ":sessionId", contributed routes
//  - the REAL host app/routes.ts and contrib/plugin-scan-state.ts, bundled unmodified
//  - the plugin route registers only after an async "scan" (400 ms), like the disk-plugin door
//  - the chat view's resume rule (chat/index.tsx:328): routeSessionIdToResume(location.pathname, pending); a
//    non-null id means "resume session <id>", which fails here (no such session) and falls back to a new chat
//    (navigate('/', {replace:true})) - the bug of t_48979450. FIX=0 uses the pre-fix pure routeSessionId.
import { useStore } from '@nanostores/react'
import { createElement as h, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import { $diskPluginsScanPending } from './hermes-src/contrib/plugin-scan-state'
import { contributedRoutes, ROUTES_AREA, routeSessionId, routeSessionIdToResume } from './hermes-src/app/routes'
import { registry } from './stubs/registry'

const FIX = new URLSearchParams(location.search).get('fix') !== '0'

function MissionControl() {
  const [, tick] = useState(0)
  useEffect(() => {
    const on = () => tick(n => n + 1)
    window.addEventListener('popstate', on)
    window.addEventListener('hashchange', on)
    return () => { window.removeEventListener('popstate', on); window.removeEventListener('hashchange', on) }
  }, [])
  // How the plugin reads its deep link: the query inside the hash, from window.location.
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '')
  const rl = useLocation()
  return h('div', { id: 'mc', 'data-report': q.get('report') ?? '', 'data-run': q.get('run') ?? '', 'data-router-search': rl.search, 'data-router-pathname': rl.pathname }, 'Mission Control page')
}

function Chat() {
  const loc = useLocation()
  const nav = useNavigate()
  const pending = useStore($diskPluginsScanPending)
  const routed = FIX ? routeSessionIdToResume(loc.pathname, pending) : routeSessionId(loc.pathname)
  useEffect(() => {
    if (routed !== null) {
      ;(window as any).__resumeAttempts = [...((window as any).__resumeAttempts ?? []), routed]
      nav('/', { replace: true }) // resume failed -> new session
    }
  }, [routed, nav])
  return h('div', { id: 'chat', 'data-session': routed ?? '' }, 'chat view')
}

function Shell() {
  const [, tick] = useState(0)
  useEffect(() => registry.subscribeArea(ROUTES_AREA, () => tick(n => n + 1)), [])
  const routes = contributedRoutes()
  return h(Routes, null,
    h(Route, { index: true, element: h(Chat) }),
    h(Route, { path: ':sessionId', element: h(Chat) }),
    ...routes.map(r => h(Route, { key: r.key, path: r.path.slice(1), element: r.render() as any })))
}

// "Async first plugin scan": pending is true synchronously at module load, the route registers 400 ms later.
$diskPluginsScanPending.set(true)
setTimeout(() => {
  registry.register(ROUTES_AREA, { id: 'mission-control-page', source: 'hermes-mission-control', data: { path: '/mission-control' }, render: () => h(MissionControl) })
  $diskPluginsScanPending.set(false)
}, 400)

createRoot(document.getElementById('root')!).render(h(HashRouter, { useTransitions: false } as any, h(Shell)))
