// The 10-second undo queue (needs-you-queue "Ten-second undo") as a pure state machine plus a thin runner with
// injected timers. A held action leaves the queue exactly once: by Undo (never sent), by its deadline (sent once)
// or by a flush when Mason leaves the page (sent once). Flushing twice, or flushing after an undo, sends nothing.

export const UNDO_MS = 10_000

export interface PendingAction<A> {
  id: string
  action: A
  /** Epoch milliseconds when the action is sent unless undone. */
  due: number
}

export interface UndoState<A> {
  pending: readonly PendingAction<A>[]
}

export function emptyUndo<A>(): UndoState<A> {
  return { pending: [] }
}

/** Holds an action. A second action for an id that is already held is ignored (no double send). */
export function enqueue<A>(s: UndoState<A>, id: string, action: A, nowMs: number, ms = UNDO_MS): UndoState<A> {
  if (s.pending.some(p => p.id === id)) return s
  return { pending: [...s.pending, { id, action, due: nowMs + ms }] }
}

/** Undo: drops the held action without sending it. */
export function cancel<A>(s: UndoState<A>, id: string): { state: UndoState<A>; cancelled: boolean } {
  const pending = s.pending.filter(p => p.id !== id)
  return {
    state: pending.length === s.pending.length ? s : { pending },
    cancelled: pending.length !== s.pending.length
  }
}

/** Removes and returns every action whose deadline has passed. */
export function takeDue<A>(s: UndoState<A>, nowMs: number): { state: UndoState<A>; due: PendingAction<A>[] } {
  const due = s.pending.filter(p => p.due <= nowMs)
  if (due.length === 0) return { state: s, due }
  return { state: { pending: s.pending.filter(p => p.due > nowMs) }, due }
}

/** Removes and returns every held action (leaving the page sends them now). */
export function flushAll<A>(s: UndoState<A>): { state: UndoState<A>; due: PendingAction<A>[] } {
  return { state: { pending: [] }, due: [...s.pending] }
}

export interface UndoRunner<A> {
  enqueue: (id: string, action: A) => void
  undo: (id: string) => boolean
  /** Sends every held action now, once. */
  flush: () => void
  pending: () => readonly PendingAction<A>[]
}

/**
 * The runner the page uses: `schedule` is `ctx.setTimeout` (returns a canceller), `send` performs the write.
 * Every send goes through the pure functions above, so the exactly-once property holds here too.
 */
export function createUndoRunner<A>(opts: {
  send: (action: A, id: string) => void
  schedule: (fn: () => void, ms: number) => () => void
  nowMs: () => number
  onChange?: (pending: readonly PendingAction<A>[]) => void
  delayMs?: number
}): UndoRunner<A> {
  let state = emptyUndo<A>()
  const timers = new Map<string, () => void>()
  const delay = opts.delayMs ?? UNDO_MS
  const changed = () => opts.onChange?.(state.pending)
  const emit = (due: PendingAction<A>[]) => {
    for (const p of due) {
      timers.get(p.id)?.()
      timers.delete(p.id)
    }
    if (due.length > 0) changed()
    for (const p of due) opts.send(p.action, p.id)
  }
  return {
    enqueue(id, action) {
      const next = enqueue(state, id, action, opts.nowMs(), delay)
      if (next === state) return
      state = next
      timers.set(
        id,
        opts.schedule(() => {
          // A timer may fire a hair before the wall clock reaches `due`: its own action is due by definition.
          const own = state.pending.find(p => p.id === id)
          const r = takeDue(state, Math.max(opts.nowMs(), own?.due ?? 0))
          state = r.state
          emit(r.due)
        }, delay)
      )
      changed()
    },
    undo(id) {
      const r = cancel(state, id)
      state = r.state
      if (r.cancelled) {
        timers.get(id)?.()
        timers.delete(id)
        changed()
      }
      return r.cancelled
    },
    flush() {
      const r = flushAll(state)
      state = r.state
      emit(r.due)
    },
    pending: () => state.pending
  }
}

export interface InflightEntry {
  /** The card's block event id the write answered (a new event on the same item is a new question). */
  eventId: number | null
  label: string
}

/**
 * Decisions and reviews that left the undo queue and are still being written: from the send until the write has
 * settled and the summary has been re-read. Their controls stay disabled and the same item/event cannot be queued
 * again meanwhile. Lives with the plugin (not the page), so it survives the page being closed and reopened.
 */
export interface Inflight {
  has: (id: string, eventId?: number | null) => boolean
  add: (id: string, entry: InflightEntry) => void
  remove: (id: string) => void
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
    entries: () => map,
    subscribe: fn => {
      subs.add(fn)
      return () => subs.delete(fn)
    }
  }
}
