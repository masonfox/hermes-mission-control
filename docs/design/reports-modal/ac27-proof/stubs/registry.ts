// Stand-in for the host registry: only getArea/subscribeArea, enough for contributedRoutes().
type C = { id: string; source?: string; data?: unknown; render?: () => unknown; title?: string }
const areas = new Map<string, C[]>()
const subs = new Set<() => void>()
export const registry = {
  getArea: (a: string) => areas.get(a) ?? [],
  subscribeArea: (_a: string, fn: () => void) => { subs.add(fn); return () => subs.delete(fn) },
  register: (a: string, c: C) => { areas.set(a, [...(areas.get(a) ?? []), c]); for (const s of subs) s() }
}
