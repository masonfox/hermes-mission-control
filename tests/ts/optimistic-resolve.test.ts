// Optimistic removal of resolved Needs-you items (needs-you-queue "Optimistic removal of resolved items"): the
// in-flight `hidden` flag, the page model leaving hidden items out of every figure, and the real page: removal at the
// click (desktop and phone sheet), rollback on failure, a stale pre-write poll that cannot resurrect, the empty state.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guardStateResponse, guardSummary } from '../../src/core/guards.ts'
import { createInflight } from '../../src/core/inflight.ts'
import { buildPage } from '../../src/core/page-model.ts'
import type { Summary } from '../../src/core/types.ts'
import { KEYS } from '../../src/data/keys.ts'
import type { HostNode } from './fakes/react.ts'
import { readJson } from './helpers.ts'
import { click, mountPage } from './page-harness.ts'
import { deferred, runPlugin } from './plugin-run.ts'

// ── Registry and model (pure) ──

test('inflight: hidden entries are listed by hidden(); reveal clears the flag but keeps the entry', () => {
  const f = createInflight()
  let notified = 0
  f.subscribe(() => notified++)
  f.add('card:a', { eventId: 1, label: 'Merge', hidden: true })
  f.add('card:b', { eventId: 2, label: 'Send note' })
  assert.deepEqual([...f.hidden()], ['card:a'])
  f.reveal('card:a')
  assert.deepEqual([...f.hidden()], [])
  assert.equal(f.has('card:a', 1), true, 'still in flight (controls disabled) until the re-read')
  const before = notified
  f.reveal('card:a')
  f.reveal('card:b')
  f.reveal('card:none')
  assert.equal(notified, before, 'revealing a visible or unknown entry notifies nobody')
})

const model = (hidden?: ReadonlySet<string>, edit?: (s: Summary) => void) => {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value as Summary
  edit?.(summary)
  const state = guardStateResponse(readJson('tests/fixtures/state.sample.json')).value
  const now = summary.generated_at
  return buildPage({
    now,
    summary: { ok: true, summary, at: now },
    state: { ok: true, response: state },
    gateway: { at: now, profiles: [] },
    lastVisitAt: null,
    filter: { bot: null, query: '' },
    ...(hidden === undefined ? {} : { hidden })
  })
}

test('page model: a hidden item leaves the list, the badge and the headline; the board read keeps it', () => {
  const full = model()
  const m = model(new Set(['card:t_7a9e0b11']))
  assert.ok(full.needsYou.some(i => i.key === 'card:t_7a9e0b11'))
  assert.ok(!m.needsYou.some(i => i.key === 'card:t_7a9e0b11'))
  assert.equal(m.badgeCount, full.badgeCount - 1)
  assert.notEqual(m.headline, full.headline)
  // The page's draft-restore bookkeeping reads the card's event from the unfiltered board.
  assert.ok(m.classified.needsYou.some(i => i.key === 'card:t_7a9e0b11'))
})

test('page model: hiding the only item gives the empty state', () => {
  const only = (s: Summary) => {
    s.kanban.cards = s.kanban.cards.filter(c => c.id === 't_7a9e0b11')
    s.cron = []
  }
  assert.equal(model(undefined, only).needsYouEmpty, false)
  const m = model(new Set(['card:t_7a9e0b11']), only)
  assert.equal(m.needsYouEmpty, true)
  assert.equal(m.badgeCount, 0)
  assert.equal(m.oldestWait, null)
})

// ── The real page ──

const FALLBACK = 't_7a9e0b11' // a blocked librarian card with a prose reason (Send & resume, Send note), event 20

/** The sample board with the fallback card dropped once `gone()` says the backend has resolved it. */
const board =
  (gone: () => boolean) =>
  (s: { kanban: { cards: Record<string, unknown>[] } }): void => {
    if (gone()) s.kanban.cards = s.kanban.cards.filter(c => c.id !== FALLBACK)
  }

test('page: a resolving action removes the item at the click, before the write settles', async () => {
  const write = deferred<unknown>()
  let resolved = false
  const p = await mountPage({ summary: board(() => resolved), write: () => write.promise })
  p.expand(FALLBACK)
  p.type('go with A')
  click(p.button('Send & resume'))
  assert.equal(p.row(FALLBACK), undefined, 'still listed after the click')
  assert.equal(p.cardWrites().length, 1)
  await p.run.flush()
  assert.equal(p.row(FALLBACK), undefined, 'listed again while the write is out')
  resolved = true
  write.resolve({ ok: true, card: { id: FALLBACK, status: 'ready' } })
  await p.run.flush()
  assert.equal(p.row(FALLBACK), undefined)
  assert.ok(p.run.toasts.includes('Sent · librarian will resume'), p.run.toasts.join(' | '))
})

test('page: a failed write puts the item back with the failure toast and the typed text', async () => {
  const reread = deferred<void>()
  let hold = false
  const p = await mountPage({
    write: async () => {
      throw new Error('502: {"error":"cli_failed","step":"comment","detail":"boom"}')
    },
    summaryGate: () => (hold ? reread.promise : undefined)
  })
  const reads = p.summaryReads()
  p.expand(FALLBACK)
  p.type('go with A')
  hold = true
  click(p.button('Send & resume'))
  assert.equal(p.row(FALLBACK), undefined)
  await p.run.flush()
  // Back before the post-failure re-read lands.
  assert.equal(p.summaryReads(), reads + 1, 'no post-failure summary read')
  assert.ok(p.row(FALLBACK), 'the item did not come back after the failure')
  assert.ok(
    p.run.toasts.some(t => t.startsWith('Could not send')),
    p.run.toasts.join(' | ')
  )
  assert.ok(!p.run.toasts.includes('Sent · librarian will resume'), 'a failed write was confirmed')
  // Back as it was: still expanded, the text in its box.
  assert.equal(p.head(FALLBACK)?.props['aria-expanded'], true)
  assert.equal(p.box()?.props.value, 'go with A')
  reread.resolve()
  await p.run.flush()
  assert.ok(p.row(FALLBACK), 'the re-read lost the item')
})

test('closed page: a write that fails after the page closed restores the badge at once', async () => {
  let fail: (e: Error) => void = () => undefined
  const p = await mountPage({
    write: () =>
      new Promise((_resolve, reject) => {
        fail = reject
      })
  })
  const count = (label: unknown) => Number(/:(\d+)$/.exec(String(label))?.[1])
  const before = count(p.run.navLabel())
  assert.ok(Number.isFinite(before), `no count in the badge: ${String(p.run.navLabel())}`)
  p.expand(FALLBACK)
  p.type('go with A')
  click(p.button('Send & resume'))
  await p.run.flush()
  assert.equal(count(p.run.navLabel()), before - 1, 'the badge still counts the item while the write is out')
  p.root.unmount()
  await p.run.flush()
  fail(new Error('502: {"error":"cli_failed","step":"comment","detail":"boom"}'))
  await p.run.flush()
  // No timer advanced: the background refresh has not run.
  assert.equal(count(p.run.navLabel()), before, 'the badge stayed low after the item came back')
})

test('page: a summary poll that started before the write settled never brings the item back', async () => {
  const write = deferred<unknown>()
  const held: ReturnType<typeof deferred<void>>[] = []
  let hold = false
  let resolved = false
  const p = await mountPage({
    summary: board(() => resolved),
    write: () => write.promise,
    summaryGate: () => {
      if (!hold) return undefined
      const d = deferred<void>()
      held.push(d)
      return d.promise
    }
  })
  const badge = p.run.navLabel()
  const menu = p
    .within(p.row(FALLBACK))
    .find(n => n.type === 'DropdownMenuItem' && p.text(n) === 'Resume without reply')
  assert.ok(menu !== undefined)
  ;(menu.props.onSelect as () => void)()
  assert.equal(p.row(FALLBACK), undefined)
  const count = (label: unknown) => Number(/:(\d+)$/.exec(String(label))?.[1])
  assert.ok(Number.isFinite(count(badge)), `no count in the badge before the click: ${String(badge)}`)
  await p.run.flush()
  const during = count(p.run.navLabel())
  assert.ok(Number.isFinite(during), `no count in the badge while the write is out: ${String(p.run.navLabel())}`)
  assert.equal(during, count(badge) - 1, 'the badge still counts the item while the write is out')
  // A poll starts and lands while the write is out, with the pre-write board (the card still blocked).
  void p.run.queryClient.invalidateQueries({ queryKey: KEYS.summary })
  await p.run.flush()
  assert.equal(p.row(FALLBACK), undefined, 'a pre-write poll resurrected the item')
  // Another poll starts before the write settles and is still out when it does.
  hold = true
  void p.run.queryClient.invalidateQueries({ queryKey: KEYS.summary })
  await p.run.flush()
  assert.equal(held.length, 1)
  resolved = true
  write.resolve({ ok: true, card: { id: FALLBACK, status: 'ready' } })
  await p.run.flush()
  assert.equal(held.length, 2, 'no post-write summary read')
  // The stale poll lands first (it must be dropped), then the post-write read.
  held[0]?.resolve()
  await p.run.flush()
  assert.equal(p.row(FALLBACK), undefined, 'the stale poll resurrected the item')
  held[1]?.resolve()
  await p.run.flush()
  assert.equal(p.row(FALLBACK), undefined, 'the post-write board still lists the item')
  const after = count(p.run.navLabel())
  assert.ok(Number.isFinite(after), `no count in the badge after the write: ${String(p.run.navLabel())}`)
  assert.equal(after, count(badge) - 1, 'the badge still counts the resolved item')
})

test('page: Send note leaves the item listed with its sending state', async () => {
  const write = deferred<unknown>()
  const p = await mountPage({ write: () => write.promise })
  p.expand(FALLBACK)
  p.type('just a note')
  click(p.button('Send note'))
  assert.ok(p.row(FALLBACK), 'a note-only write removed the item')
  assert.ok(p.nodes().some(n => p.text(n) === 'Sent · stays blocked'))
  write.resolve({ ok: true })
  await p.run.flush()
  assert.ok(!p.run.toasts.includes('Sent · stays blocked'), 'the row still carries the status: no toast')
})

test('phone: acting on the only item closes the sheet and shows the empty state at once', async () => {
  const write = deferred<unknown>()
  const p = await mountPage({
    narrow: true,
    write: () => write.promise,
    summary: s => {
      s.kanban.cards = s.kanban.cards.filter(c => c.id === 't_3b3fb006')
      ;(s as unknown as { cron: unknown[] }).cron = []
    }
  })
  p.expand('t_3b3fb006')
  assert.ok(p.sheet())
  click(p.within(p.sheet()).find(n => n.type === 'Button' && p.text(n) === 'Merge editions'))
  assert.equal(p.sheet(), undefined, 'the sheet stayed open')
  assert.equal(p.row('t_3b3fb006'), undefined)
  assert.ok(
    p.nodes().some(n => p.text(n) === 'Nothing needs you'),
    'no empty state while the write is out'
  )
  assert.equal(p.run.navLabel(), 'nav.label', 'the badge still counts the item')
  write.resolve({ ok: true })
  await p.run.flush()
})

// ── Approvals ──

interface ApprovalOptions {
  /** Called when an approval.pending read starts; the read answers once the returned promise settles. */
  gate?: () => Promise<void> | undefined
  /** True once the gateway no longer has the approval pending (checked when the read starts). */
  answered?: () => boolean
  /** Render at phone width. */
  narrow?: boolean
  /** Request ids the waiting session has pending (default: one, 'req'); read when an approval.pending read starts. */
  pending?: () => string[]
  /** Edits the sample summary before it is served. */
  summary?: (s: { kanban: { cards: Record<string, unknown>[] }; cron: unknown[] }) => void
}

async function pageWithApproval(respond: () => Promise<unknown>, opts: ApprovalOptions = {}) {
  const run = await runPlugin({
    requestProfile: async (r, method) => {
      const profile = typeof r === 'string' ? r : (r as { profile: string }).profile
      if (method === 'approval.respond') return respond()
      if (method === 'inbox.list') return { items: [] }
      if (method === 'session.active_list')
        return {
          sessions:
            profile === 'ops'
              ? [{ id: 'ops_w1', title: 'Deploy', source: 'desktop', status: 'waiting', last_active: 1 }]
              : []
        }
      if (method === 'approval.pending') {
        const gone = opts.answered?.() === true
        const ids = opts.pending?.() ?? ['req']
        await opts.gate?.()
        return {
          approvals: gone
            ? []
            : ids.map(id => ({
                request_id: id,
                command: id === 'req' ? 'rm -rf build' : `rm -rf ${id}`,
                description: 'clean',
                choices: ['once']
              }))
        }
      }
      return {}
    },
    narrow: opts.narrow === true,
    rest: async path => {
      if (path !== '/summary') return readJson('tests/fixtures/state.sample.json')
      const s = readJson('tests/fixtures/summary.sample.json') as Parameters<NonNullable<ApprovalOptions['summary']>>[0]
      opts.summary?.(s)
      return s
    }
  })
  const root = run.mountPage()
  await run.flush()
  const nodes = () => run.R.allNodes(root.tree())
  const button = (label: string) => nodes().find(n => n.type === 'Button' && run.R.textOf(n) === label)
  const allow = () => button('Allow')
  const deny = () => button('Deny')
  /** The open phone sheet (data-mc-sheet), or undefined. */
  const sheet = () => nodes().find(n => n.props['data-mc-sheet'] !== undefined)
  /** The row head (role=button) whose text includes `text`. */
  const head = (text: string) => nodes().find(n => n.props.role === 'button' && run.R.textOf(n).includes(text))
  const within = (n: HostNode | undefined) => (n === undefined ? [] : run.R.allNodes([n]))
  return { run, nodes, allow, deny, sheet, head, within }
}

test('page: Allow removes the approval at the click and keeps it out until a post-answer gateway read', async () => {
  const answer = deferred<unknown>()
  const held: ReturnType<typeof deferred<void>>[] = []
  let hold = false
  let answered = false
  const p = await pageWithApproval(() => answer.promise, {
    answered: () => answered,
    gate: () => {
      if (!hold) return undefined
      const d = deferred<void>()
      held.push(d)
      return d.promise
    }
  })
  assert.ok(p.allow(), 'no approval row')
  click(p.allow())
  assert.equal(p.allow(), undefined, 'still listed after the click')
  // A gateway poll that still sees the pending approval lands while the answer is out.
  void p.run.queryClient.invalidateQueries({ queryKey: KEYS.gateway })
  await p.run.flush()
  assert.equal(p.allow(), undefined, 'a pre-answer poll resurrected the approval')
  // Another poll starts before the answer settles and is still out when it does.
  hold = true
  void p.run.queryClient.invalidateQueries({ queryKey: KEYS.gateway })
  await p.run.flush()
  assert.equal(held.length, 1)
  answered = true
  answer.resolve({ ok: true })
  await p.run.flush()
  assert.ok(p.run.calls.some(c => c.name === 'approval.respond'))
  assert.equal(held.length, 2, 'no post-answer gateway read')
  assert.equal(p.allow(), undefined, 'the approval came back when the answer settled')
  // The stale poll lands first (it still lists the approval), then the post-answer read.
  held[0]?.resolve()
  await p.run.flush()
  assert.equal(p.allow(), undefined, 'the stale poll resurrected the approval')
  held[1]?.resolve()
  await p.run.flush()
  assert.equal(p.allow(), undefined, 'the post-answer read still lists the approval')
})

test('page: a failed Allow puts the approval back and says so', async () => {
  const reread = deferred<void>()
  let hold = false
  const p = await pageWithApproval(
    async () => {
      throw new Error('boom')
    },
    { gate: () => (hold ? reread.promise : undefined) }
  )
  const reads = () => p.run.calls.filter(c => c.name === 'approval.pending').length
  const before = reads()
  hold = true
  click(p.allow())
  assert.equal(p.allow(), undefined)
  await p.run.flush()
  // Back before the post-failure gateway re-read lands.
  assert.equal(reads(), before + 1, 'no post-failure gateway read')
  assert.ok(p.allow(), 'the approval did not come back')
  assert.ok(p.run.toasts.includes('Could not answer here. Open the thread to answer it there.'))
  reread.resolve()
  await p.run.flush()
  assert.ok(p.allow(), 'the re-read lost the approval')
})

test('page: after a failed Allow the restored buttons stay disabled until the gateway re-read lands', async () => {
  const reread = deferred<void>()
  let hold = false
  const p = await pageWithApproval(
    async () => {
      throw new Error('boom')
    },
    { gate: () => (hold ? reread.promise : undefined) }
  )
  const deny = p.deny
  assert.equal(p.allow()?.props.disabled, false)
  hold = true
  click(p.allow())
  await p.run.flush()
  assert.ok(p.allow(), 'the approval did not come back')
  assert.equal(p.allow()?.props.disabled, true, 'Allow is enabled while its retry would be ignored')
  assert.equal(deny()?.props.disabled, true, 'Deny is enabled while its retry would be ignored')
  assert.ok(
    p.nodes().some(n => p.run.R.textOf(n) === 'Allow · sending…'),
    'the pending indicator does not name the action'
  )
  reread.resolve()
  await p.run.flush()
  assert.equal(p.allow()?.props.disabled, false, 'Allow stayed disabled after the re-read')
  assert.equal(deny()?.props.disabled, false, 'Deny stayed disabled after the re-read')
})

test('phone: Allow in the sheet moves it to the next item; on the only item it closes the sheet', async () => {
  const answer = deferred<unknown>()
  // Needs you lists t_3b3fb006, t_7a9e0b11, then the approval: acting on the last item wraps to the first.
  const p = await pageWithApproval(() => answer.promise, {
    narrow: true,
    summary: s => {
      s.kanban.cards = s.kanban.cards.filter(c => c.id === 't_3b3fb006' || c.id === FALLBACK)
      s.cron = []
    }
  })
  click(p.head('Deploy'))
  assert.ok(p.sheet(), 'no sheet for the approval')
  click(p.within(p.sheet()).find(n => n.type === 'Button' && p.run.R.textOf(n) === 'Allow'))
  assert.ok(p.sheet(), 'the sheet closed with other items still waiting')
  const shown = p.run.R.textOf(p.sheet() as HostNode)
  assert.ok(shown.includes('t_3b3fb006') && !shown.includes(FALLBACK), 'the sheet did not wrap to the next item')
  answer.resolve({ ok: true })
  await p.run.flush()

  const only = deferred<unknown>()
  const q = await pageWithApproval(() => only.promise, {
    narrow: true,
    summary: s => {
      s.kanban.cards = []
      s.cron = []
    }
  })
  click(q.head('Deploy'))
  assert.ok(q.sheet(), 'no sheet for the approval')
  click(q.within(q.sheet()).find(n => n.type === 'Button' && q.run.R.textOf(n) === 'Allow'))
  assert.equal(q.sheet(), undefined, 'the sheet stayed open on the only item')
  only.resolve({ ok: true })
  await q.run.flush()
})

test('phone: once a gateway refresh drops the approval the sheet opened on, Allow on the replacement still advances (wraps)', async () => {
  const answer = deferred<unknown>()
  let pending = ['req-a', 'req-b']
  // Needs you lists t_3b3fb006, t_7a9e0b11, then the approvals req-a and req-b.
  const p = await pageWithApproval(() => answer.promise, {
    narrow: true,
    pending: () => pending,
    summary: s => {
      s.kanban.cards = s.kanban.cards.filter(c => c.id === 't_3b3fb006' || c.id === FALLBACK)
      s.cron = []
    }
  })
  const shown = () => p.run.R.textOf(p.sheet() as HostNode)
  click(p.head('Deploy'))
  assert.ok(p.sheet(), 'no sheet for the approval')
  assert.ok(shown().includes('rm -rf req-a'), shown())
  // req-a is answered elsewhere: the sheet hands over to req-b, now at its position.
  pending = ['req-b']
  void p.run.queryClient.invalidateQueries({ queryKey: KEYS.gateway })
  await p.run.flush()
  assert.ok(shown().includes('rm -rf req-b') && !shown().includes('rm -rf req-a'), shown())
  click(p.within(p.sheet()).find(n => n.type === 'Button' && p.run.R.textOf(n) === 'Allow'))
  // The answered row leaves the list: the sheet wraps to the first row rather than staying on its neighbour.
  assert.ok(p.sheet(), 'the sheet closed with other items still waiting')
  assert.ok(shown().includes('t_3b3fb006') && !shown().includes(FALLBACK), shown())
  answer.resolve({ ok: true })
  await p.run.flush()
})
