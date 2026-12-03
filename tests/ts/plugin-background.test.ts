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
