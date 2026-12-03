// Serializes what the page shows for overlapping PUT /state writes. Each write is applied optimistically at once.
// A server response is only published when it is the sole write of its burst: with two writes in flight (snooze A,
// then snooze B) either response can describe a state without the other's op, so publishing it would re-show a
// row the user just snoozed. When an overlapping burst settles, the cache becomes the burst's starting state plus
// every op that succeeded (in send order), and a fresh GET /state reconciles it with the file. A lone failed write
// rolls back only what it showed optimistically (a non-optimistic write never touched the cache, which may since
// hold a newer read) and then re-reads.
import type { StateSource } from '../core/page-model.ts'
import type { StateOp } from './actions.ts'
import { applyStateOp } from './state-ops.ts'

export interface StateWriterDeps {
  get: () => StateSource | undefined
  set: (value: StateSource) => void
  /** PUT /state; resolves with the guarded response (the new state source). */
  put: (op: StateOp) => Promise<StateSource>
  /** Re-reads GET /state (after an overlapping burst). */
  refetch: () => void
}

export type StateWriter = (op: StateOp, options?: { optimistic?: boolean }) => Promise<boolean>

function withOp(source: StateSource, op: StateOp): StateSource {
  return { ...source, response: { ...source.response, state: applyStateOp(source.response.state, op) } }
}

export function createStateWriter(deps: StateWriterDeps): StateWriter {
  let pending = 0
  let seq = 0
  let base: StateSource | undefined
  let sent = 0
  let failed = false
  let optimisticShown = false
  let last: StateSource | undefined
  const succeeded: { seq: number; op: StateOp }[] = []

  const settle = () => {
    if (sent === 1 && !failed && last !== undefined) deps.set(last)
    else if (base !== undefined && (sent > 1 || optimisticShown)) {
      const ops = [...succeeded].sort((a, b) => a.seq - b.seq).map(x => x.op)
      deps.set(ops.reduce(withOp, base))
    }
    if (sent > 1 || failed) deps.refetch()
  }

  return async (op, options = {}) => {
    const current = deps.get()
    if (pending === 0) {
      base = current
      sent = 0
      failed = false
      optimisticShown = false
      last = undefined
      succeeded.length = 0
    }
    pending++
    sent++
    const mine = ++seq
    if (options.optimistic !== false && current !== undefined) {
      deps.set(withOp(current, op))
      optimisticShown = true
    }
    let ok = false
    try {
      last = await deps.put(op)
      succeeded.push({ seq: mine, op })
      ok = true
    } catch {
      failed = true
    }
    pending--
    if (pending === 0) settle()
    return ok
  }
}
