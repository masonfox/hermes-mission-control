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

/** The HTTP status a REST error carries as a field (`status`, `statusCode` or `response.status`), else null. */
function statusOf(e: unknown): number | null {
  if (typeof e !== 'object' || e === null) return null
  const r = e as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } }
  for (const v of [r.status, r.statusCode, r.response?.status]) if (typeof v === 'number') return v
  return null
}

/** The top-level `error` of the JSON body in a "<status>: <body>" error message (or a bare JSON message), else null. */
function bodyError(message: string): string | null {
  const json = /^\s*\d{3}\s*:\s*([\s\S]*)$/.exec(message)?.[1] ?? message
  try {
    const body: unknown = JSON.parse(json)
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
      const err = (body as { error?: unknown }).error
      return typeof err === 'string' ? err : null
    }
  } catch {
    // Not a JSON body.
  }
  return null
}

/**
 * True when a REST error is the backend's 409 stale-card conflict: a structured status decides when present;
 * otherwise only a leading "409" status in the message, or a top-level body `"error": "stale"`. Words such as
 * "conflict" inside another error's detail (a 502 from the CLI) are not a conflict.
 */
export function isConflict(e: unknown): boolean {
  const status = statusOf(e)
  if (status !== null) return status === 409
  const message = errorText(e)
  return /^\s*409\b/.test(message) || bodyError(message) === 'stale'
}

/**
 * True when a REST error says the route does not exist on the running backend (a plain 404/405, or the framework's
 * "Not Found" / "Method Not Allowed" body): a gateway started before the plugin gained the route. The backend's own
 * 404 (`{"error": "not_found"}`, an unknown card) is not this.
 */
export function isMissingRoute(e: unknown): boolean {
  const status = statusOf(e)
  const message = errorText(e)
  if (bodyError(message) !== null) return false
  if (status !== null) return status === 404 || status === 405
  return /^\s*(404|405)\b/.test(message) || /\b(Not Found|Method Not Allowed)\b/.test(message)
}

/** True when the backend reports that the `hermes kanban` command it ran failed (502 `{"error": "cli_failed"}`). */
export function isCliFailure(e: unknown): boolean {
  const message = errorText(e)
  if (bodyError(message) === 'cli_failed') return true
  if (typeof e === 'object' && e !== null) {
    const r = e as { body?: unknown; data?: unknown; detail?: unknown; response?: { data?: unknown } }
    for (const b of [r.body, r.data, r.detail, r.response?.data]) {
      if (typeof b === 'object' && b !== null && (b as { error?: unknown }).error === 'cli_failed') return true
    }
  }
  return false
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
