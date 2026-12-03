// The real page (src/ui/page.tsx) mounted with the fake runtime (tests/ts/plugin-run.ts): decision sends.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { KEYS } from '../../src/data/keys.ts'
import type { HostNode } from './fakes/react.ts'
import { readJson } from './helpers.ts'
import { deferred, runPlugin } from './plugin-run.ts'

function click(n: HostNode | undefined): void {
  assert.ok(n !== undefined, 'no such element')
  ;(n.props.onClick as () => void)()
}

async function pageWithSlowCardWrites() {
  const write = deferred<void>()
  const run = await runPlugin({
    requestProfile: async (_r, method) =>
      method === 'inbox.list' ? { items: [] } : method === 'session.active_list' ? { sessions: [] } : {},
    rest: async path => {
      if (path.startsWith('/cards/')) {
        await write.promise
        return { ok: true }
      }
      return readJson(path === '/summary' ? 'tests/fixtures/summary.sample.json' : 'tests/fixtures/state.sample.json')
    }
  })
  const root = run.mountPage()
  await run.flush()
  const nodes = () => run.R.allNodes(root.tree())
  const button = (label: string) => nodes().find(n => n.type === 'Button' && run.R.textOf(n) === label) as HostNode
  const cardWrites = () => run.calls.filter(c => c.kind === 'rest' && c.name.startsWith('POST /cards/'))
  // Expand the first Needs-you row (a decision card).
  click(nodes().find(n => n.props.role === 'button'))
  return { run, root, write, button, cardWrites }
}

test('a sent decision cannot be queued again while its write is in flight', async () => {
  const { run, write, button, cardWrites } = await pageWithSlowCardWrites()
  click(button('Merge editions'))
  await run.advance(10_000) // the undo window ends: the write is sent and is still out
  assert.equal(cardWrites().length, 1)
  assert.equal(button('Merge editions').props.disabled, true, 'controls re-enabled while the write is in flight')
  assert.equal(button('Keep both, link as related').props.disabled, true)
  // Even a stray activation does not queue the same item and event again.
  click(button('Merge editions'))
  await run.advance(10_000)
  assert.equal(cardWrites().length, 1)
  // Settled and reconciled: the controls come back.
  write.resolve()
  await run.flush()
  assert.equal(button('Merge editions').props.disabled, false)
})

test('the in-flight guard survives the page being closed and reopened during the write', async () => {
  const { run, root, write, button, cardWrites } = await pageWithSlowCardWrites()
  click(button('Merge editions'))
  await run.advance(10_000)
  root.unmount()
  const again = run.mountPage()
  await run.flush()
  const nodes = () => run.R.allNodes(again.tree())
  click(nodes().find(n => n.props.role === 'button'))
  const merge = nodes().find(n => n.type === 'Button' && run.R.textOf(n) === 'Merge editions') as HostNode
  assert.equal(merge.props.disabled, true)
  click(merge)
  await run.advance(10_000)
  assert.equal(cardWrites().length, 1)
  write.resolve()
  await run.flush()
})

test('the a shortcut sends the typed decision note with the recommended option', async () => {
  const { run, root, write, cardWrites } = await pageWithSlowCardWrites()
  write.resolve()
  const nodes = () => run.R.allNodes(root.tree())
  const box = nodes().find(n => n.type === 'Textarea')
  assert.ok(box !== undefined)
  ;(box.props.onChange as (e: unknown) => void)({ target: { value: '  keep the newer scan  ' } })
  // Focus is back on the expanded row (not in the text box); press a.
  const main = nodes().find(n => n.type === 'main')
  assert.ok(main !== undefined)
  main.dom.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'a' }))
  await run.advance(10_000)
  assert.equal(cardWrites().length, 1)
  const body = cardWrites()[0]?.params as { note?: string; decision: string }
  assert.equal(body.note, 'keep the newer scan')
  // The note is used once: the box is cleared.
  assert.equal(nodes().find(n => n.type === 'Textarea')?.props.value ?? '', '')
})

test('a write that settles while the page is closed is reconciled before a remount re-enables its controls', async () => {
  const write = deferred<void>()
  let summaryGate: Promise<void> | null = null
  const run = await runPlugin({
    requestProfile: async (_r, method) =>
      method === 'inbox.list' ? { items: [] } : method === 'session.active_list' ? { sessions: [] } : {},
    rest: async path => {
      if (path.startsWith('/cards/')) {
        await write.promise
        return { ok: true }
      }
      if (path === '/summary' && summaryGate !== null) await summaryGate
      return readJson(path === '/summary' ? 'tests/fixtures/summary.sample.json' : 'tests/fixtures/state.sample.json')
    }
  })
  const root = run.mountPage()
  await run.flush()
  const first = () => run.R.allNodes(root.tree())
  click(first().find(n => n.props.role === 'button'))
  click(first().find(n => n.type === 'Button' && run.R.textOf(n) === 'Merge editions'))
  await run.advance(10_000) // sent; the write is still out
  root.unmount()
  const reads = () => run.calls.filter(c => c.name === 'GET /summary').length
  const before = reads()
  const summaryRead = deferred<void>()
  summaryGate = summaryRead.promise
  write.resolve() // settles with no page mounted
  await run.flush()
  assert.equal(reads(), before + 1, 'the inactive summary was not re-read after the write')
  // Until that read settles, a remount on the cached pre-write summary keeps the controls closed.
  const again = run.mountPage()
  await run.flush()
  const nodes = () => run.R.allNodes(again.tree())
  click(nodes().find(n => n.props.role === 'button'))
  const merge = () => nodes().find(n => n.type === 'Button' && run.R.textOf(n) === 'Merge editions') as HostNode
  assert.equal(merge().props.disabled, true, 'stale controls exposed before reconciliation')
  summaryRead.resolve()
  await run.flush()
  assert.equal(merge().props.disabled, false)
})

test('a pre-write summary refetch replaced mid-reconciliation never opens the gate or lands afterwards', async () => {
  const write = deferred<void>()
  const summaryGates: { resolve: () => void; promise: Promise<void> }[] = []
  let gateSummary = false
  const run = await runPlugin({
    requestProfile: async (_r, method) =>
      method === 'inbox.list' ? { items: [] } : method === 'session.active_list' ? { sessions: [] } : {},
    rest: async path => {
      if (path.startsWith('/cards/')) {
        await write.promise
        return { ok: true }
      }
      if (path === '/summary' && gateSummary) {
        const d = deferred<void>()
        summaryGates.push(d)
        await d.promise
      }
      return readJson(path === '/summary' ? 'tests/fixtures/summary.sample.json' : 'tests/fixtures/state.sample.json')
    }
  })
  const root = run.mountPage()
  await run.flush()
  const nodes = () => run.R.allNodes(root.tree())
  click(nodes().find(n => n.props.role === 'button'))
  click(nodes().find(n => n.type === 'Button' && run.R.textOf(n) === 'Merge editions'))
  await run.advance(10_000) // sent; the write is still out
  // A poll/event refetch starts before the write settles (it would carry the pre-write summary).
  gateSummary = true
  void run.queryClient.invalidateQueries({ queryKey: KEYS.summary })
  await run.flush()
  assert.equal(summaryGates.length, 1)
  const writesBefore = run.queryClient.writes.length
  write.resolve()
  await run.flush()
  assert.equal(summaryGates.length, 2, 'no post-write summary read')
  // The cancelled pre-write fetch finishes: it must not land, and the gate must stay closed.
  summaryGates[0]?.resolve()
  await run.flush()
  const merge = () => nodes().find(n => n.type === 'Button' && run.R.textOf(n) === 'Merge editions') as HostNode
  assert.equal(run.queryClient.writes.length, writesBefore, 'the cancelled pre-write summary landed')
  assert.equal(merge()?.props.disabled ?? true, true, 'gate opened on the pre-write summary')
  summaryGates[1]?.resolve()
  await run.flush()
  assert.equal(merge().props.disabled, false)
  root.unmount()
})
