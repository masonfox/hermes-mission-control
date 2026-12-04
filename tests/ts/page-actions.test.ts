// The real page (src/ui/page.tsx) mounted with the fake runtime (tests/ts/plugin-run.ts): decision sends.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { KEYS } from '../../src/data/keys.ts'
import type { HostNode } from './fakes/react.ts'
import { readJson } from './helpers.ts'
import { click as clickNode, mountPage } from './page-harness.ts'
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

// ── Send & resume, Send note, Resume without reply (revise-mission-control-ui task 3.4) ──
// t_7a9e0b11 is a blocked librarian card with a prose reason (a fallback card: no decision buttons), event 20.

const FALLBACK = 't_7a9e0b11'

test('Send & resume is held 10 s with the resulting status, then posts exactly once', async () => {
  const p = await mountPage()
  p.expand(FALLBACK)
  p.type('  Go with A, but keep the mobi until the EPUB is verified ')
  clickNode(p.button('Send & resume'))
  assert.ok(
    p.nodes().some(n => p.text(n) === 'Sent · librarian will resume'),
    'held message'
  )
  assert.ok(p.buttons('Undo').length > 0)
  await p.run.advance(9_999)
  assert.equal(p.cardWrites().length, 0)
  await p.run.advance(1)
  assert.deepEqual(
    p.cardWrites().map(c => [c.name, c.params]),
    [
      [
        `POST /cards/${FALLBACK}/resume`,
        { event_id: 20, text: 'Go with A, but keep the mobi until the EPUB is verified' }
      ]
    ]
  )
  await p.run.advance(30_000)
  assert.equal(p.cardWrites().length, 1)
})

test('Undo within 10 s writes nothing and puts the typed text back in the reply box', async () => {
  const p = await mountPage()
  p.expand(FALLBACK)
  p.type('keep the mobi')
  clickNode(p.button('Send & resume'))
  assert.equal(p.box()?.props.value, '')
  clickNode(p.button('Undo'))
  await p.run.advance(20_000)
  assert.equal(p.cardWrites().length, 0)
  assert.equal(p.box()?.props.value, 'keep the mobi')
})

test('leaving the page during the hold flushes the held write once (decision.md condition b)', async () => {
  const p = await mountPage()
  p.expand(FALLBACK)
  p.type('note for later')
  clickNode(p.button('Send note'))
  const doc = (globalThis as unknown as { document: EventTarget & { visibilityState: string } }).document
  doc.visibilityState = 'hidden'
  doc.dispatchEvent(new Event('visibilitychange'))
  await p.run.flush()
  assert.deepEqual(
    p.cardWrites().map(c => [c.name, c.params]),
    [[`POST /cards/${FALLBACK}/reply`, { event_id: 20, text: 'note for later' }]]
  )
  await p.run.advance(20_000)
  doc.visibilityState = 'visible'
  assert.equal(p.cardWrites().length, 1, 'sent twice')
})

test('Send note is held with "Sent · stays blocked" and posts only the comment', async () => {
  const p = await mountPage()
  p.expand(FALLBACK)
  p.type('just a note')
  clickNode(p.button('Send note'))
  assert.ok(p.nodes().some(n => p.text(n) === 'Sent · stays blocked'))
  await p.run.advance(10_000)
  assert.deepEqual(
    p.cardWrites().map(c => [c.name, c.params]),
    [[`POST /cards/${FALLBACK}/reply`, { event_id: 20, text: 'just a note' }]]
  )
})

test('Resume without reply from ⋯ is held and unblocks with no text', async () => {
  const p = await mountPage()
  const menu = p
    .within(p.row(FALLBACK))
    .find(n => n.type === 'DropdownMenuItem' && p.text(n) === 'Resume without reply')
  assert.ok(menu !== undefined)
  ;(menu.props.onSelect as () => void)()
  assert.ok(p.nodes().some(n => p.text(n) === 'Resumed · librarian will pick it up'))
  await p.run.advance(10_000)
  assert.deepEqual(
    p.cardWrites().map(c => [c.name, c.params]),
    [[`POST /cards/${FALLBACK}/resume`, { event_id: 20 }]]
  )
})

test('a 409 when the held resume is sent refreshes the queue and says the card changed', async () => {
  const p = await mountPage({
    write: async () => {
      throw Object.assign(new Error('409: {"error":"stale"}'), { statusCode: 409 })
    }
  })
  p.expand(FALLBACK)
  p.type('go')
  clickNode(p.button('Send & resume'))
  const before = p.summaryReads()
  await p.run.advance(10_000)
  assert.ok(p.run.toasts.includes('This card changed since you opened it. The page has been refreshed.'))
  assert.ok(p.summaryReads() > before, 'queue not refreshed')
})

test('502 at the comment step: the CLI-failure toast and the text is back in the box', async () => {
  const p = await mountPage({
    write: async () => {
      throw new Error('502: {"error":"cli_failed","step":"comment","detail":"boom"}')
    }
  })
  p.expand(FALLBACK)
  p.type('go with A')
  clickNode(p.button('Send & resume'))
  await p.run.advance(10_000)
  assert.ok(
    p.run.toasts.includes(
      'Could not send: the Hermes kanban command failed. Nothing was changed. The details are in the Hermes logs (errors.log).'
    )
  )
  assert.equal(p.box()?.props.value, 'go with A')
  assert.equal(p.buttons('Retry resume').length, 0)
})

test('502 at the unblock step: "Sent as a note · resume failed"; Retry resume posts the same body', async () => {
  let fail = true
  const p = await mountPage({
    write: async () => {
      if (fail) throw new Error('502: {"error":"cli_failed","step":"unblock","code":1}')
      return { ok: true, card: { id: FALLBACK, status: 'ready' } }
    }
  })
  p.expand(FALLBACK)
  p.type('go with A')
  clickNode(p.button('Send & resume'))
  await p.run.advance(10_000)
  assert.ok(p.run.toasts.includes('Sent as a note · resume failed'))
  assert.ok(p.nodes().some(n => p.text(n) === 'Sent as a note · resume failed'))
  fail = false
  clickNode(p.button('Retry resume'))
  // The retry is held 10 s like the first send, with the resulting status as its message.
  assert.ok(p.nodes().some(n => p.text(n) === 'Sent · librarian will resume'))
  assert.equal(p.cardWrites().length, 1)
  await p.run.advance(10_000)
  const writes = p.cardWrites()
  assert.equal(writes.length, 2)
  assert.deepEqual(writes[1]?.params, writes[0]?.params)
  assert.equal(writes[1]?.name, `POST /cards/${FALLBACK}/resume`)
  assert.equal(p.buttons('Retry resume').length, 0)
})

test('Undo of a held Retry resume sends nothing and keeps the failure and the empty box', async () => {
  const p = await mountPage({
    write: async () => {
      throw new Error('502: {"error":"cli_failed","step":"unblock","code":1}')
    }
  })
  p.expand(FALLBACK)
  p.type('go with A')
  clickNode(p.button('Send & resume'))
  await p.run.advance(10_000)
  clickNode(p.button('Retry resume'))
  clickNode(p.button('Undo'))
  await p.run.advance(10_000)
  assert.equal(p.cardWrites().length, 1)
  assert.equal(p.buttons('Retry resume').length, 1)
  assert.ok(p.nodes().some(n => p.text(n) === 'Sent as a note · resume failed'))
  assert.equal(p.box()?.props.value, '')
})

test('a failed resume is dropped once the card shows a newer block event', async () => {
  let newer = false
  const p = await mountPage({
    summary: s => {
      const c = s.kanban.cards.find(x => x.id === FALLBACK)
      if (c !== undefined && newer) c.event_id = 21
    },
    write: async () => {
      newer = true
      throw new Error('502: {"error":"cli_failed","step":"unblock","code":1}')
    }
  })
  p.expand(FALLBACK)
  p.type('go with A')
  clickNode(p.button('Send & resume'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.ok(p.run.toasts.includes('Sent as a note · resume failed'))
  assert.equal(p.buttons('Retry resume').length, 0)
  assert.ok(!p.nodes().some(n => p.text(n) === 'Sent as a note · resume failed'))
})

test('a returned status that contradicts the prediction is stated', async () => {
  const p = await mountPage({ write: async () => ({ ok: true, card: { id: FALLBACK, status: 'todo' } }) })
  p.expand(FALLBACK)
  p.type('go')
  clickNode(p.button('Send & resume'))
  await p.run.advance(10_000)
  assert.ok(p.run.toasts.includes('Sent · back to todo, waits on another card'), p.run.toasts.join(' | '))
})

test('an open parent predicts "back to todo" in the held message', async () => {
  const p = await mountPage({
    summary: s => {
      const c = s.kanban.cards.find(x => x.id === FALLBACK)
      if (c !== undefined) c.open_parents = 1
    }
  })
  p.expand(FALLBACK)
  p.type('go')
  clickNode(p.button('Send & resume'))
  assert.ok(p.nodes().some(n => p.text(n) === 'Sent · back to todo, waits on 1 card'))
})

test('send buttons are always shown on a blocked card, disabled with the helper until text is typed', async () => {
  const p = await mountPage()
  p.expand(FALLBACK)
  assert.equal(p.button('Send & resume').props.disabled, true)
  assert.equal(p.button('Send note').props.disabled, true)
  assert.ok(p.nodes().some(n => p.text(n) === 'Type a reply to enable'))
  assert.equal(p.button('Send & resume').props.variant, 'default', 'fallback: Send & resume is the filled primary')
  assert.equal(p.button('Send note').props.variant, 'outline')
  p.type('   ')
  assert.equal(p.button('Send & resume').props.disabled, true)
  p.type('ok')
  assert.equal(p.button('Send & resume').props.disabled, false)
  assert.equal(p.button('Send note').props.disabled, false)
  assert.ok(!p.nodes().some(n => p.text(n) === 'Type a reply to enable'))
})

test('on a card with decision buttons both send actions are outlined', async () => {
  const p = await mountPage()
  p.expand('t_3b3fb006')
  p.type('ok')
  assert.equal(p.button('Send & resume').props.variant, 'outline')
  assert.equal(p.button('Send note').props.variant, 'outline')
  assert.equal(p.button('Keep both, link as related').props.variant, 'default')
})

test('a decision whose unblock step fails says the comment was saved and choosing again re-sends the same body', async () => {
  let fail = true
  const p = await mountPage({
    write: async () => {
      if (fail) throw new Error('502: {"error":"cli_failed","step":"unblock","code":1}')
      return { ok: true, card: { id: 't_3b3fb006', status: 'ready' } }
    }
  })
  p.expand('t_3b3fb006')
  p.type('link them')
  clickNode(p.button('Keep both, link as related'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.ok(p.run.toasts.includes('Comment saved, but the card did not move. Choose again to finish.'))
  assert.ok(!p.run.toasts.includes('Could not send. Nothing was changed.'))
  // The note is back, so the same choice rebuilds the identical body and the backend skips the saved comment.
  assert.equal(p.box()?.props.value, 'link them')
  fail = false
  clickNode(p.button('Keep both, link as related'))
  await p.run.advance(10_000)
  await p.run.flush()
  const writes = p.cardWrites()
  assert.equal(writes.length, 2)
  assert.equal(writes[1]?.name, writes[0]?.name)
  assert.deepEqual(writes[1]?.params, writes[0]?.params)
  assert.equal((writes[0]?.params as { note?: string } | undefined)?.note, 'link them')
})

test('Undo never overwrites text typed after the write was queued', async () => {
  const p = await mountPage()
  p.expand(FALLBACK)
  p.type('first')
  clickNode(p.button('Send & resume'))
  assert.equal(p.box()?.props.value ?? '', '')
  p.type('newer')
  clickNode(p.button('Undo'))
  await p.run.advance(10_000)
  assert.equal(p.cardWrites().length, 0)
  assert.equal(p.box()?.props.value, 'newer')
})

test('a review whose complete step fails says the comment was saved; a comment-step failure changed nothing', async () => {
  let step = 'complete'
  const p = await mountPage({
    write: async () => {
      throw new Error(`502: {"error":"cli_failed","step":"${step}","code":1}`)
    }
  })
  p.expand('t_4a4b4c4d')
  p.type('ship it')
  clickNode(p.button('Accept'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.deepEqual(p.run.toasts, ['Comment saved, but the card did not move. Choose again to finish.'])
  assert.equal(p.box()?.props.value, 'ship it')
  step = 'comment'
  clickNode(p.button('Accept'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.equal(
    p.run.toasts.at(-1),
    'Could not send: the Hermes kanban command failed. Nothing was changed. The details are in the Hermes logs (errors.log).'
  )
  assert.equal(p.box()?.props.value, 'ship it')
})

test('a 409 from the re-check after the comment refreshes and says the card changed, without putting the text back', async () => {
  const p = await mountPage({
    write: async () => {
      throw Object.assign(
        new Error('409: {"error":"stale","status":"blocked","event_id":21,"step":"unblock","comment_saved":true}'),
        { statusCode: 409 }
      )
    }
  })
  p.expand(FALLBACK)
  p.type('go with A')
  clickNode(p.button('Send & resume'))
  const before = p.summaryReads()
  await p.run.advance(10_000)
  await p.run.flush()
  assert.deepEqual(p.run.toasts, ['This card changed since you opened it. The page has been refreshed.'])
  assert.ok(p.summaryReads() > before, 'queue not refreshed')
  assert.equal(p.box()?.props.value ?? '', '')
  assert.equal(p.buttons('Retry resume').length, 0)
})

test('a 503 from the re-check after the comment offers Retry resume, not "Nothing was changed"', async () => {
  const p = await mountPage({
    write: async () => {
      throw new Error('503: {"error":"kanban_unavailable","step":"unblock","comment_saved":true,"detail":"locked"}')
    }
  })
  p.expand(FALLBACK)
  p.type('go with A')
  clickNode(p.button('Send & resume'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.ok(p.run.toasts.includes('Sent as a note · resume failed'))
  assert.ok(!p.run.toasts.includes('Could not send. Nothing was changed.'))
  assert.equal(p.buttons('Retry resume').length, 1)
  assert.equal(p.box()?.props.value ?? '', '')
})

test('a note restored after a partial failure is cleared once the card shows a newer event', async () => {
  let newer = false
  const p = await mountPage({
    summary: s => {
      const c = s.kanban.cards.find(x => x.id === 't_3b3fb006')
      if (c !== undefined && newer) c.event_id = 999
    },
    write: async () => {
      newer = true
      throw new Error('503: {"error":"kanban_unavailable","step":"unblock","comment_saved":true,"detail":"locked"}')
    }
  })
  p.expand('t_3b3fb006')
  p.type('link them')
  clickNode(p.button('Keep both, link as related'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.ok(p.run.toasts.includes('Comment saved, but the card did not move. Choose again to finish.'))
  // The same card is back with a newer block event: the saved note is not carried into it.
  assert.ok(p.buttons('Keep both, link as related').length > 0)
  assert.equal(p.box()?.props.value ?? '', '')
})

test('a restored note that was edited is kept when the card shows a newer event', async () => {
  let newer = false
  const p = await mountPage({
    summary: s => {
      const c = s.kanban.cards.find(x => x.id === 't_3b3fb006')
      if (c !== undefined && newer) c.event_id = 999
    },
    write: async () => {
      throw new Error('503: {"error":"kanban_unavailable","step":"unblock","comment_saved":true,"detail":"locked"}')
    }
  })
  p.expand('t_3b3fb006')
  p.type('link them')
  clickNode(p.button('Keep both, link as related'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.equal(p.box()?.props.value, 'link them')
  p.type('link them, and drop the old scan')
  newer = true
  const before = p.summaryReads()
  await p.run.queryClient.invalidateQueries({ queryKey: KEYS.summary })
  await p.run.flush()
  assert.ok(p.summaryReads() > before, 'the summary was not re-read')
  assert.equal(p.box()?.props.value, 'link them, and drop the old scan')
})

test('a note restored after a partial failure survives search hiding the card; the same choice re-sends the same body', async () => {
  let fail = true
  const p = await mountPage({
    write: async () => {
      if (fail) throw new Error('502: {"error":"cli_failed","step":"unblock","code":1}')
      return { ok: true, card: { id: 't_3b3fb006', status: 'ready' } }
    }
  })
  p.expand('t_3b3fb006')
  p.type('link them')
  clickNode(p.button('Keep both, link as related'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.equal(p.box()?.props.value, 'link them')
  const search = () => p.nodes().find(n => n.type === 'SearchField') as HostNode
  ;(search().props.onChange as (v: string) => void)('no card matches this zzzz')
  await p.run.flush()
  assert.equal(p.head('t_3b3fb006'), undefined, 'search did not hide the card')
  ;(search().props.onClear as () => void)()
  await p.run.flush()
  if (p.box() === undefined) p.expand('t_3b3fb006')
  assert.equal(p.box()?.props.value, 'link them')
  fail = false
  clickNode(p.button('Keep both, link as related'))
  await p.run.advance(10_000)
  await p.run.flush()
  const writes = p.cardWrites()
  assert.equal(writes.length, 2)
  assert.equal(writes[1]?.name, writes[0]?.name)
  assert.deepEqual(writes[1]?.params, writes[0]?.params)
})

test('Undo of a held re-choice never restores a saved note once the card shows a newer event', async () => {
  let newer = false
  const p = await mountPage({
    summary: s => {
      const c = s.kanban.cards.find(x => x.id === 't_3b3fb006')
      if (c !== undefined && newer) c.event_id = 999
    },
    write: async () => {
      throw new Error('502: {"error":"cli_failed","step":"unblock","code":1}')
    }
  })
  p.expand('t_3b3fb006')
  p.type('link them')
  clickNode(p.button('Keep both, link as related'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.equal(p.box()?.props.value, 'link them')
  // Choose again: the restored note is consumed into the held action.
  clickNode(p.button('Keep both, link as related'))
  assert.equal(p.box()?.props.value ?? '', '')
  newer = true
  const before = p.summaryReads()
  await p.run.queryClient.invalidateQueries({ queryKey: KEYS.summary })
  await p.run.flush()
  assert.ok(p.summaryReads() > before, 'the summary was not re-read')
  clickNode(p.button('Undo'))
  await p.run.advance(10_000)
  await p.run.flush()
  assert.equal(p.cardWrites().length, 1)
  if (p.box() === undefined) p.expand('t_3b3fb006')
  assert.equal(p.box()?.props.value ?? '', '')
})

test('a resume against a backend without the route says it is out of date, and keeps the text', async () => {
  const p = await mountPage({
    write: async () => {
      throw Object.assign(new Error('Not Found'), { status: 404 })
    }
  })
  p.expand(FALLBACK)
  p.type('Do both')
  clickNode(p.button('Send & resume'))
  await p.run.advance(10_000)
  const stale =
    'Could not send: the Mission Control backend is older than this page. Restart the Hermes gateway, then try again. Nothing was changed.'
  assert.ok(p.run.toasts.includes(stale), p.run.toasts.join(' | '))
  assert.ok(!p.run.toasts.includes('Could not send. Nothing was changed.'))
  assert.equal(p.box()?.props.value, 'Do both')
})

test('any other failure keeps the generic "Could not send" toast', async () => {
  const p = await mountPage({
    write: async () => {
      throw new Error('network down')
    }
  })
  p.expand(FALLBACK)
  p.type('Do both')
  clickNode(p.button('Send & resume'))
  await p.run.advance(10_000)
  assert.ok(p.run.toasts.includes('Could not send. Nothing was changed.'), p.run.toasts.join(' | '))
})
