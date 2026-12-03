// React Query keys in the app's shared client, namespaced by the plugin id.
import { PLUGIN_ID } from '../core/ids.ts'

export const KEYS = {
  all: [PLUGIN_ID] as const,
  summary: [PLUGIN_ID, 'summary'] as const,
  state: [PLUGIN_ID, 'state'] as const,
  gateway: [PLUGIN_ID, 'gateway'] as const,
  report: (connection: string, profile: string, sessionId: string) =>
    [PLUGIN_ID, 'report', connection, profile, sessionId] as const
}

/** Polling intervals (the spec floor is 15 s). */
export const POLL = Object.freeze({ summary: 30_000, state: 30_000, gateway: 20_000, background: 60_000 })
