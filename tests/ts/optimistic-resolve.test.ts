// Optimistic removal of resolved Needs-you items (needs-you-queue "Optimistic removal of resolved items"): the
// in-flight `hidden` flag, the page model leaving hidden items out of every figure, and the real page: removal at the
// click (desktop and phone sheet), rollback on failure, a stale pre-write poll that cannot resurrect, the empty state.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guardStateResponse, guardSummary } from '../../src/core/guards.ts'
import { createInflight } from '../../src/core/inflight.ts'
import { buildPage } from '../../src/core/page-model.ts'
import type { Summary } from '../../src/core/types.ts'
import { readJson } from './helpers.ts'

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
