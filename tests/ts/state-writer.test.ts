import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StateSource } from '../../src/core/page-model.ts'
import type { StateFile } from '../../src/core/types.ts'
import type { StateOp } from '../../src/data/actions.ts'
import { applyStateOp } from '../../src/data/state-ops.ts'
import { createStateWriter } from '../../src/data/state-writer.ts'

const EMPTY: StateFile = { version: 1, snoozes: [], archived: [], last_visit_at: null } as StateFile

function source(state: StateFile): StateSource {
  return { ok: true, response: { ok: true, state } } as unknown as StateSource
}

/** A fake server that applies ops in arrival order but lets the test settle each PUT response whenever it likes. */
function harness() {
  let cache: StateSource | undefined = source(EMPTY)
  let server = EMPTY
  let refetches = 0
  const deferred: { op: StateOp; resolve: () => void; reject: () => void }[] = []
  const writer = createStateWriter({
    get: () => cache,
    set: v => {
      cache = v
    },
    put: op =>
      new Promise<StateSource>((resolve, reject) => {
        server = applyStateOp(server, op)
        const snapshot = server
        deferred.push({ op, resolve: () => resolve(source(snapshot)), reject })
      }),
    refetch: () => {
      refetches++
    }
  })
  const snoozed = () => (cache?.response.state.snoozes ?? []).map(s => s.key).sort()
  const set = (v: StateSource) => {
    cache = v
  }
  return { writer, deferred, snoozed, set, refetches: () => refetches, cache: () => cache }
}

const tick = () => new Promise(r => setImmediate(r))

test('a single write publishes its server response', async () => {
  const h = harness()
  const done = h.writer({ op: 'snooze', key: 'a', until: 10 })
  assert.deepEqual(h.snoozed(), ['a'])
  h.deferred[0]?.resolve()
  assert.equal(await done, true)
  assert.deepEqual(h.snoozed(), ['a'])
  assert.equal(h.refetches(), 0)
})

test('overlapping snoozes: an older response never re-shows the other snoozed row', async () => {
  const h = harness()
  const a = h.writer({ op: 'snooze', key: 'a', until: 10 })
  const b = h.writer({ op: 'snooze', key: 'b', until: 10 })
  assert.deepEqual(h.snoozed(), ['a', 'b'])
  // A's response (server state without B) arrives while B is still in flight.
  h.deferred[0]?.resolve()
  await a
  assert.deepEqual(h.snoozed(), ['a', 'b'], 'B re-shown by the stale response for A')
  h.deferred[1]?.resolve()
  await b
  assert.deepEqual(h.snoozed(), ['a', 'b'])
  assert.equal(h.refetches(), 1, 'an overlapping burst is reconciled with one GET /state')
})

test('overlapping snoozes settling out of order keep both rows hidden', async () => {
  const h = harness()
  const a = h.writer({ op: 'snooze', key: 'a', until: 10 })
  const b = h.writer({ op: 'snooze', key: 'b', until: 10 })
  h.deferred[1]?.resolve()
  await b
  h.deferred[0]?.resolve() // the last response to arrive describes the older state (A only)
  await a
  assert.deepEqual(h.snoozed(), ['a', 'b'])
})

test('a failed write in an overlapping burst rolls back only its own op', async () => {
  const h = harness()
  const a = h.writer({ op: 'snooze', key: 'a', until: 10 })
  const b = h.writer({ op: 'snooze', key: 'b', until: 10 })
  h.deferred[0]?.reject()
  assert.equal(await a, false)
  assert.deepEqual(h.snoozed(), ['a', 'b'], 'nothing published while B is in flight')
  h.deferred[1]?.resolve()
  assert.equal(await b, true)
  assert.deepEqual(h.snoozed(), ['b'])
  assert.equal(h.refetches(), 1)
})

test('a single failed write restores the previous state', async () => {
  const h = harness()
  const a = h.writer({ op: 'snooze', key: 'a', until: 10 })
  h.deferred[0]?.reject()
  assert.equal(await a, false)
  assert.deepEqual(h.snoozed(), [])
})

test('a non-optimistic write (leaving: set_last_visit) during a snooze does not re-show the row', async () => {
  const h = harness()
  const a = h.writer({ op: 'snooze', key: 'a', until: 10 })
  const leave = h.writer({ op: 'set_last_visit', at: 99 }, { optimistic: false })
  assert.equal(h.cache()?.response.state.last_visit_at, null, 'not applied before the server confirms')
  h.deferred[1]?.resolve()
  await leave
  await tick()
  h.deferred[0]?.resolve()
  await a
  assert.deepEqual(h.snoozed(), ['a'])
  assert.equal(h.cache()?.response.state.last_visit_at, 99)
})

test('a lone failed non-optimistic write leaves a newer cached read alone and re-reads', async () => {
  const h = harness()
  const leave = h.writer({ op: 'set_last_visit', at: 99 }, { optimistic: false })
  // A newer GET /state lands while the PUT is out (a poll or the closed-page refresh).
  const newer = { ok: true, response: { ok: true, state: { ...EMPTY, snoozes: [{ key: 'z', until: 5 }] } } }
  h.set(newer as unknown as StateSource)
  h.deferred[0]?.reject()
  assert.equal(await leave, false)
  assert.deepEqual(h.snoozed(), ['z'], 'the failed write restored an older snapshot')
  assert.equal(h.refetches(), 1)
})

test('a lone failed optimistic write rolls back and re-reads', async () => {
  const h = harness()
  const a = h.writer({ op: 'snooze', key: 'a', until: 10 })
  h.deferred[0]?.reject()
  assert.equal(await a, false)
  assert.deepEqual(h.snoozed(), [])
  assert.equal(h.refetches(), 1)
})
