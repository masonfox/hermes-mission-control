// The Snoozed view under Needs you: hidden by default, one click to open, title/source/resurface time, Unsnooze,
// and the empty state. The active list is unchanged.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HostNode } from './fakes/react.ts'
import { click, mountPage } from './page-harness.ts'

type Page = Awaited<ReturnType<typeof mountPage>>
const snoozedRows = (p: Page) => p.nodes().filter(n => n.props['data-mc-snoozed-row'] !== undefined)

/** Snoozes the sample decision card t_3b3fb006 for a day from the real clock the page ticks on. */
const snoozeDecision = {
  state: (s: { state: { snoozes: unknown[] } }) => {
    s.state.snoozes = [{ key: 'card:t_3b3fb006', until: Math.floor(Date.now() / 1000) + 86400 }]
  }
}

test('snoozed items are hidden by default and not in the active list', async () => {
  const p = await mountPage(snoozeDecision)
  assert.equal(snoozedRows(p).length, 0)
  assert.equal(p.row('t_3b3fb006'), undefined, 'snoozed card must not be in the active list')
  assert.equal(p.buttons('Show snoozed (1)').length, 1)
})

test('one click shows the snoozed item with title, source and resurface time', async () => {
  const p = await mountPage(snoozeDecision)
  click(p.button('Show snoozed (1)'))
  await p.run.flush()
  const rows = snoozedRows(p)
  assert.equal(rows.length, 1)
  const text = p.text(rows[0] as HostNode)
  assert.match(text, /t_3b3fb006/)
  assert.match(text, /Back in Needs you /)
  assert.equal(p.buttons('Hide snoozed (1)').length, 1)
})

test('Unsnooze writes the state change', async () => {
  const p = await mountPage(snoozeDecision)
  click(p.button('Show snoozed (1)'))
  await p.run.flush()
  click(p.button('Unsnooze'))
  await p.run.flush()
  const put = p.run.calls.find(c => c.kind === 'rest' && c.name.startsWith('PUT /state'))
  assert.ok(put !== undefined, 'no state write')
})

test('empty state when nothing is snoozed', async () => {
  const p = await mountPage({
    state: s => {
      s.state.snoozes = []
    }
  })
  click(p.button('Show snoozed (0)'))
  await p.run.flush()
  assert.ok(p.nodes().some(n => p.text(n) === 'No snoozed items'))
})
