// What every component needs, passed down once from register(): the plugin context (timers, listeners, events,
// i18n), the data source and the write actions. Components never reach for globals.
import type { PluginContext } from '@hermes/plugin-sdk'
import { createContext, useContext } from 'react'
import type { Inflight } from '../core/undo.ts'
import type { Actions } from '../data/actions.ts'
import type { DataSource } from '../data/source.ts'

export interface MissionControl {
  ctx: PluginContext
  ds: DataSource
  actions: Actions
  /** Re-labels the sidebar row with the Needs-you count. */
  setBadge: (count: number) => void
  /** Tells the background badge refresh whether the page is open (it then polls itself). */
  setPageOpen: (open: boolean) => void
  /** Decisions/reviews being written (kept across page remounts). */
  inflight: Inflight
}

export const MCContext = createContext<MissionControl | null>(null)

export function useMC(): MissionControl {
  const v = useContext(MCContext)
  if (v === null) throw new Error('Mission Control context missing')
  return v
}
