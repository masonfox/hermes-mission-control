// Card writes in flight: from the click until the write has settled and the summary has been re-read.

export interface InflightEntry {
  /** The card's block event id the write answered (a new event on the same item is a new question). */
  eventId: number | null
  label: string
  /** Optimistic removal: the item is left out of Needs you while the write is out. Set for actions that resolve the
   * item; cleared by `reveal` when the write fails, so the item comes back with its failure. */
  hidden?: boolean
}

/**
 * Card writes (decisions, reviews, notes, resumes) that are still being written: from the click until the write has
 * settled and the summary has been re-read. Their controls stay disabled and the same item/event cannot be queued
 * again meanwhile (a double-click sends once). Lives with the plugin (not the page), so it survives the page being closed and reopened.
 */
export interface Inflight {
  has: (id: string, eventId?: number | null) => boolean
  add: (id: string, entry: InflightEntry) => void
  remove: (id: string) => void
  /** Clears `hidden` (a failed write): the item is listed again while its entry stays until the re-read. */
  reveal: (id: string) => void
  /** Item keys currently hidden (optimistic removal). */
  hidden: () => ReadonlySet<string>
  entries: () => ReadonlyMap<string, InflightEntry>
  subscribe: (fn: () => void) => () => void
}

export function createInflight(): Inflight {
  let map: ReadonlyMap<string, InflightEntry> = new Map()
  const subs = new Set<() => void>()
  const set = (next: Map<string, InflightEntry>) => {
    map = next
    for (const fn of subs) fn()
  }
  return {
    has: (id, eventId) => {
      const e = map.get(id)
      return e !== undefined && (eventId === undefined || e.eventId === eventId)
    },
    add: (id, entry) => set(new Map(map).set(id, entry)),
    remove: id => {
      if (!map.has(id)) return
      const next = new Map(map)
      next.delete(id)
      set(next)
    },
    reveal: id => {
      const e = map.get(id)
      if (e === undefined || e.hidden !== true) return
      set(new Map(map).set(id, { ...e, hidden: false }))
    },
    hidden: () => new Set([...map].filter(([, e]) => e.hidden === true).map(([k]) => k)),
    entries: () => map,
    subscribe: fn => {
      subs.add(fn)
      return () => subs.delete(fn)
    }
  }
}
