// The closed-page badge refresh in src/plugin.tsx, run for real against a fake SDK (tests/ts/plugin-run.ts).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StateSource } from '../../src/core/page-model.ts'
import { KEYS } from '../../src/data/keys.ts'
import { readJson } from './helpers.ts'
import { deferred, runPlugin } from './plugin-run.ts'

test('a background snapshot never overwrites newer foreground data after the page opens', async () => {
  const gate = deferred<void>()
  const run = await runPlugin({
    requestProfile: async (_route, method) => {
      await gate.promise // every gateway read is slow
      return method === 'inbox.list' ? { items: [] } : { sessions: [] }
    },
    rest: async path =>
      readJson(path === '/summary' ? 'tests/fixtures/summary.sample.json' : 'tests/fixtures/state.sample.json')
  })
  await run.advance(2_000) // the first background refresh starts; summary and state answer at once
  await run.flush()
  // The page opens and publishes a newer state (a snooze PUT result) while the gateway read is still out.
  run.mc().setPageOpen(true)
  const newer: StateSource = {
    ok: true,
    response: {
      ok: true,
      label: null,
      state: { version: 1, snoozes: [{ key: 'card:t_1', until: 1 }], archived: [], last_visit_at: null }
    }
  }
  run.queryClient.setQueryData(KEYS.state, newer)
  gate.resolve()
  await run.flush()
  assert.equal(run.queryClient.getQueryData(KEYS.state), newer)
  assert.equal(run.queryClient.getQueryData(KEYS.gateway), undefined, 'a superseded gateway snapshot was published')
})

test('the background refresh publishes each source as soon as it is read and labels the badge when all settle', async () => {
  const gate = deferred<void>()
  const run = await runPlugin({
    requestProfile: async (_route, method) => {
      await gate.promise
      return method === 'inbox.list' ? { items: [] } : { sessions: [] }
    },
    rest: async path =>
      readJson(path === '/summary' ? 'tests/fixtures/summary.sample.json' : 'tests/fixtures/state.sample.json')
  })
  await run.advance(2_000)
  await run.flush()
  // Summary and state are not held back by the slow gateway read.
  assert.notEqual(run.queryClient.getQueryData(KEYS.summary), undefined)
  assert.notEqual(run.queryClient.getQueryData(KEYS.state), undefined)
  gate.resolve()
  await run.flush()
  assert.notEqual(run.queryClient.getQueryData(KEYS.gateway), undefined)
  assert.equal(typeof run.navLabel(), 'string')
})

test('a background batch that straddles a page visit does not overwrite the badge the page left', async () => {
  const gate = deferred<void>()
  const run = await runPlugin({
    requestProfile: async (_route, method) => {
      await gate.promise
      return method === 'inbox.list' ? { items: [] } : { sessions: [] }
    },
    rest: async path =>
      readJson(path === '/summary' ? 'tests/fixtures/summary.sample.json' : 'tests/fixtures/state.sample.json')
  })
  await run.advance(2_000) // the background batch has read summary and state; the gateway read is still out
  await run.flush()
  // The page opens, a snooze lands, the page sets the badge from its newer data, and the page closes.
  run.mc().setPageOpen(true)
  run.mc().setBadge(42)
  run.mc().setPageOpen(false)
  const foreground = run.navLabel()
  gate.resolve()
  await run.flush()
  assert.equal(run.navLabel(), foreground, 'a superseded batch replaced the foreground badge')
})

test('a closed-page badge is built from the newest cached data, not a summary a write superseded mid-batch', async () => {
  const start = async (summaryPath: string, noCards = false) => {
    const gate = deferred<void>()
    const run = await runPlugin({
      requestProfile: async (_route, method) => {
        await gate.promise
        return method === 'inbox.list' ? { items: [] } : { sessions: [] }
      },
      rest: async path => {
        if (path !== '/summary') return readJson('tests/fixtures/state.sample.json')
        const raw = readJson(summaryPath) as { kanban: { cards: unknown[] } }
        if (noCards) raw.kanban.cards = []
        return raw
      }
    })
    await run.advance(2_000) // the batch has read summary and state; the gateway read is still out
    await run.flush()
    return { run, gate }
  }
  const settle = async (r: { run: Awaited<ReturnType<typeof runPlugin>>; gate: { resolve: () => void } }) => {
    r.gate.resolve()
    await r.run.flush()
    return r.run.navLabel()
  }
  const SAMPLE = 'tests/fixtures/summary.sample.json'
  const stale = await settle(await start(SAMPLE)) // badge from the pre-write summary
  const fresh = await settle(await start(SAMPLE, true)) // badge from the post-write summary
  assert.notEqual(stale, fresh, 'fixture: the write must change the badge')

  // A decision write settles after the page closed: its reconciliation read replaces the cached summary (cards
  // answered) while the batch still waits on the gateway (the page never opened, so no visit guard applies).
  const r = await start(SAMPLE)
  const cached = r.run.queryClient.getQueryData<{ ok: true; summary: { kanban: { cards: unknown[] } } }>(KEYS.summary)
  assert.ok(cached?.ok)
  const newer = structuredClone(cached)
  newer.summary.kanban.cards = []
  r.run.queryClient.setQueryData(KEYS.summary, newer)
  assert.equal(await settle(r), fresh, 'the badge counted cards from the superseded summary')
})

test('a reconciliation cancel never reverts the cache to a summary older than one already published', async () => {
  // Read n (once gated) returns the fixture with n cards, so each cached summary is identifiable.
  const gates: { resolve: () => void; promise: Promise<void> }[] = []
  let gated = false
  let reads = 0
  const run = await runPlugin({
    requestProfile: async (_r, method) =>
      method === 'inbox.list' ? { items: [] } : method === 'session.active_list' ? { sessions: [] } : {},
    rest: async path => {
      if (path !== '/summary') return readJson('tests/fixtures/state.sample.json')
      const raw = readJson('tests/fixtures/summary.sample.json') as { kanban: { cards: unknown[] } }
      if (!gated) return raw
      const n = ++reads
      const d = deferred<void>()
      gates.push(d)
      await d.promise
      raw.kanban.cards = raw.kanban.cards.slice(0, n)
      return raw
    }
  })
  const page = run.mountPage()
  await run.flush()
  const cards = () =>
    run.queryClient.getQueryData<{ ok: true; summary: { kanban: { cards: unknown[] } } }>(KEYS.summary)?.summary.kanban
      .cards.length
  const full = cards()
  assert.ok(full !== undefined && full > 2)
  gated = true
  void run.mc().reconcileSummary() // decision 1's post-write read (read 1)
  await run.flush()
  void run.queryClient.invalidateQueries({ queryKey: KEYS.summary }) // a poll starts on the pre-write cache (read 2)
  await run.flush()
  gates[0]?.resolve()
  await run.flush()
  assert.equal(cards(), 1, 'decision 1 reconciled')
  void run.mc().reconcileSummary() // decision 2 cancels the poll (read 3)
  await run.flush()
  assert.equal(cards(), 1, 'the cancel reverted the cache to the pre-write summary')
  assert.ok(run.queryClient.cancels.every(c => c.options?.revert === false))
  gates[1]?.resolve()
  gates[2]?.resolve()
  await run.flush()
  assert.equal(cards(), 3)
  page.unmount()
})
