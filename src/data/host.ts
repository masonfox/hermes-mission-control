// The slice of the SDK the data layer needs, as plain types, so node tests pass fakes. The plugin passes the real
// `host` and `ctx.rest` (src/plugin.tsx); this file imports types only.
import type { PluginRestOptions, ProfileRoute } from '@hermes/plugin-sdk'

/** A profile route object from `host.profileRoutes()`, or a bare profile name (the v1/local overload). */
export type Route = ProfileRoute | string

export interface HostLike {
  profileRoutes?: () => unknown[] | Promise<unknown[]>
  requestProfile: <T>(
    route: Route,
    method: string,
    params?: Record<string, unknown>,
    timeoutMs?: number,
    options?: { spawnPriority?: 'background' | 'foreground' }
  ) => Promise<T>
}

export type RestLike = <T>(path: string, opts?: PluginRestOptions) => Promise<T>

export function routeName(route: Route): string {
  return typeof route === 'string' ? route : route.profile
}

export function errorText(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'string') return e
  return 'request failed'
}

/** True when a REST error is the backend's 409 stale-card conflict (status field, or the status in the message). */
export function isConflict(e: unknown): boolean {
  if (typeof e === 'object' && e !== null) {
    const r = e as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } }
    if (r.status === 409 || r.statusCode === 409 || r.response?.status === 409) return true
  }
  return /\b409\b|\bstale\b|conflict/i.test(errorText(e))
}

/**
 * The step a failed card write names (`{"error": "cli_failed", "step": "comment" | "unblock"}`, contract
 * "POST /cards/{id}/resume"), from a structured body or from the "<status>: <body>" error message the Desktop
 * transport throws. Null when the error names no step.
 */
export function errorStep(e: unknown): string | null {
  if (typeof e === 'object' && e !== null) {
    const r = e as { body?: unknown; data?: unknown; detail?: unknown; response?: { data?: unknown } }
    for (const b of [r.body, r.data, r.detail, r.response?.data]) {
      if (typeof b === 'object' && b !== null && typeof (b as { step?: unknown }).step === 'string') {
        return (b as { step: string }).step
      }
    }
  }
  const m = /"step"\s*:\s*"([a-z-]+)"/.exec(errorText(e))
  return m?.[1] ?? null
}
