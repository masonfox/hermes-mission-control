import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cancel, createUndoRunner, emptyUndo, enqueue, flushAll, takeDue, UNDO_MS } from '../../src/core/undo.ts'
import { uuidV4 } from '../../src/core/uuid.ts'

test('undo state machine: enqueue holds, undo cancels without sending', () => {
  let s = enqueue(emptyUndo<string>(), 'card:t_1', 'keep-both', 1000)
  assert.equal(s.pending.length, 1)
  assert.equal(s.pending[0]?.due, 1000 + UNDO_MS)
  const r = cancel(s, 'card:t_1')
  assert.equal(r.cancelled, true)
  s = r.state
  assert.equal(s.pending.length, 0)
  assert.deepEqual(takeDue(s, 1_000_000).due, [])
  assert.deepEqual(flushAll(s).due, [])
})

test('undo state machine: a second enqueue for the same id is ignored', () => {
  const s1 = enqueue(emptyUndo<string>(), 'a', 'x', 0)
  const s2 = enqueue(s1, 'a', 'y', 5)
  assert.equal(s2, s1)
})

test('undo state machine: timeout sends once', () => {
  const s = enqueue(emptyUndo<string>(), 'a', 'x', 0)
  assert.deepEqual(takeDue(s, UNDO_MS - 1).due, [])
  const r = takeDue(s, UNDO_MS)
  assert.deepEqual(
    r.due.map(p => p.action),
    ['x']
  )
  assert.deepEqual(takeDue(r.state, UNDO_MS * 5).due, [])
})

test('undo state machine: flush sends everything once; double flush is a no-op', () => {
  let s = enqueue(emptyUndo<string>(), 'a', 'x', 0)
  s = enqueue(s, 'b', 'y', 0)
  const f1 = flushAll(s)
  assert.deepEqual(
    f1.due.map(p => p.id),
    ['a', 'b']
  )
  const f2 = flushAll(f1.state)
  assert.deepEqual(f2.due, [])
})

/** Fake timers: schedule() records callbacks; fire() runs them. */
function harness() {
  let now = 0
  const timers = new Map<number, { fn: () => void; at: number }>()
  let next = 1
  const sent: string[] = []
  const runner = createUndoRunner<string>({
    send: a => sent.push(a),
    schedule: (fn, ms) => {
      const id = next++
      timers.set(id, { fn, at: now + ms })
      return () => timers.delete(id)
    },
    nowMs: () => now
  })
  const advance = (ms: number) => {
    now += ms
    for (const [id, t] of [...timers]) {
      if (t.at <= now) {
        timers.delete(id)
        t.fn()
      }
    }
  }
  return { runner, sent, advance, timers }
}

test('undo runner: undo cancels; nothing is sent later', () => {
  const h = harness()
  h.runner.enqueue('k', 'answer')
  h.advance(4000)
  assert.equal(h.runner.undo('k'), true)
  h.advance(20_000)
  h.runner.flush()
  assert.deepEqual(h.sent, [])
  assert.equal(h.timers.size, 0)
})

test('undo runner: timeout sends exactly once, a later flush sends nothing', () => {
  const h = harness()
  h.runner.enqueue('k', 'answer')
  h.advance(UNDO_MS)
  assert.deepEqual(h.sent, ['answer'])
  h.runner.flush()
  h.runner.flush()
  h.advance(UNDO_MS)
  assert.deepEqual(h.sent, ['answer'])
})

test('undo runner: flush on leave sends once and cancels the timer; double flush no-op', () => {
  const h = harness()
  h.runner.enqueue('k', 'answer')
  h.advance(3000)
  h.runner.flush()
  assert.deepEqual(h.sent, ['answer'])
  h.runner.flush()
  h.advance(UNDO_MS * 2)
  assert.deepEqual(h.sent, ['answer'])
  assert.equal(h.timers.size, 0)
  assert.equal(h.runner.undo('k'), false)
})

test('undo runner: a timer that fires a hair early still sends its own action', () => {
  let now = 0
  let fire: (() => void) | null = null
  const sent: string[] = []
  const r = createUndoRunner<string>({
    send: a => sent.push(a),
    schedule: fn => {
      fire = fn
      return () => undefined
    },
    nowMs: () => now
  })
  r.enqueue('k', 'x')
  now = UNDO_MS - 3
  ;(fire as unknown as () => void)()
  assert.deepEqual(sent, ['x'])
})

test('uuidV4: RFC 4122 v4 shape and unique', () => {
  const a = uuidV4()
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.notEqual(a, uuidV4())
})
