import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createReconciler } from '../../src/data/reconcile.ts'
import { deferred } from './plugin-run.ts'

const tick = () => new Promise(r => setImmediate(r))

function harness() {
  const reads: { resolve: (v: string) => void }[] = []
  const published: string[] = []
  let cancels = 0
  const reconcile = createReconciler<string>({
    cancel: async () => {
      cancels++
    },
    load: () => {
      const d = deferred<string>()
      reads.push(d)
      return d.promise
    },
    publish: v => published.push(v)
  })
  return { reconcile, reads, published, cancels: () => cancels }
}

test('one write: the gate opens only after its post-write read is published', async () => {
  const h = harness()
  let open = false
  void h.reconcile().then(() => {
    open = true
  })
  await tick()
  assert.equal(h.cancels(), 1, 'the in-flight (possibly pre-write) fetch is cancelled first')
  assert.equal(open, false)
  h.reads[0]?.resolve('after-1')
  await tick()
  assert.deepEqual(h.published, ['after-1'])
  assert.equal(open, true)
})

test('overlapping writes: an older read finishing first neither publishes nor opens any gate', async () => {
  const h = harness()
  const open: number[] = []
  void h.reconcile().then(() => open.push(1))
  await tick()
  void h.reconcile().then(() => open.push(2))
  await tick()
  assert.equal(h.reads.length, 2)
  h.reads[0]?.resolve('after-1-before-2') // describes a state without write 2
  await tick()
  assert.deepEqual(h.published, [], 'a read that started before write 2 settled was published')
  assert.deepEqual(open, [], 'a gate opened on a superseded read')
  h.reads[1]?.resolve('after-2')
  await tick()
  assert.deepEqual(h.published, ['after-2'])
  assert.deepEqual(open.sort(), [1, 2])
})

test('overlapping writes settling newest-first: the newest read releases every earlier waiter', async () => {
  const h = harness()
  const open: number[] = []
  void h.reconcile().then(() => open.push(1))
  await tick()
  void h.reconcile().then(() => open.push(2))
  await tick()
  h.reads[1]?.resolve('after-2')
  await tick()
  assert.deepEqual(open.sort(), [1, 2])
  h.reads[0]?.resolve('after-1-before-2')
  await tick()
  assert.deepEqual(h.published, ['after-2'], 'a late, older read overwrote the reconciled summary')
})

test('a failing read still releases its waiters (no permanently disabled controls)', async () => {
  let open = false
  const reconcile = createReconciler<string>({
    cancel: async () => undefined,
    load: () => Promise.reject(new Error('boom')),
    publish: () => assert.fail('nothing to publish')
  })
  await reconcile().then(() => {
    open = true
  })
  assert.equal(open, true)
})
