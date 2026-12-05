// Phone polish from the mobile QA follow-up (N5, N6, N7, N8, N10, N11, N13): what the page renders on a phone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HostNode } from './fakes/react.ts'
import { click, mountPage } from './page-harness.ts'

const LONG = 'Merge it now and let the release workflow cut the tag'

function withLongOption(s: { kanban: { cards: Record<string, unknown>[] } }) {
  s.kanban.cards.push({
    id: 't_7f0a0001',
    title: 'Mission Control PR #6: decide how to land it',
    assignee: 'dev',
    status: 'blocked',
    block_kind: 'needs_input',
    event_id: 7001,
    since: (s as unknown as { generated_at: number }).generated_at - 3 * 3600,
    reason: `ASK: How should PR #6 land?\nOPTIONS: merge=${LONG} | hold=Hold it\nRECOMMEND: merge`,
    review_summary_full: null,
    session_id: null,
    open_parents: 0
  })
}

test('N8: on a phone the collapsed row names the whole recommendation and has no action button', async () => {
  const p = await mountPage({ narrow: true, summary: withLongOption })
  const row = p.within(p.row('t_7f0a0001'))
  assert.ok(
    row.some(n => n.type === 'div' && p.text(n).includes(`Rec: ${LONG}`)),
    'meta line is clamped'
  )
  assert.equal(
    row.some(n => n.type === 'Button'),
    false,
    'a phone row carries no action button (the sheet shows the whole label)'
  )
})

test('N8: on desktop the clamped labels are unchanged', async () => {
  const p = await mountPage({ summary: withLongOption })
  const row = p.within(p.row('t_7f0a0001'))
  assert.equal(
    row.some(n => n.type === 'Button' && p.text(n) === LONG),
    false
  )
  assert.ok(row.some(n => n.type === 'Button' && p.text(n).endsWith('…')))
})

test('N8: on a phone the sheet shows every option button shows its whole label', async () => {
  const p = await mountPage({ narrow: true, summary: withLongOption })
  p.expand('t_7f0a0001')
  const buttons = p.within(p.sheet()).filter(n => n.type === 'Button')
  assert.ok(buttons.some(b => p.text(b) === LONG))
  assert.equal(
    buttons.some(b => p.text(b).endsWith('…')),
    false
  )
})

test('N11: in the phone sheet the recommendation is not repeated as a bold line above its own button', async () => {
  const p = await mountPage({ narrow: true, summary: withLongOption })
  p.expand('t_7f0a0001')
  const rec = p.within(p.sheet()).filter(n => n.type === 'div' && p.text(n) === LONG)
  assert.equal(rec.length, 0)
})

test('N10: the keyboard hint footer is not rendered on a phone, and stays on desktop', async () => {
  const phone = await mountPage({ narrow: true })
  assert.equal(
    phone.nodes().some(n => n.type === 'footer' && p2(phone, n).includes('move')),
    false
  )
  const desk = await mountPage()
  assert.ok(desk.nodes().some(n => n.type === 'footer' && p2(desk, n).includes('move')))
})

function p2(p: Awaited<ReturnType<typeof mountPage>>, n: HostNode): string {
  return p.text(n)
}

test('N13: the totals "N snoozed" chip opens the Snoozed view', async () => {
  const now = Math.floor(Date.now() / 1000)
  const p = await mountPage({
    narrow: true,
    state: s => {
      s.state.snoozes = [{ key: 'card:t_3b3fb006', until: now + 86400 }]
    }
  })
  assert.equal(
    p.nodes().some(n => n.props['data-mc-snoozed-row'] !== undefined),
    false
  )
  const chip = p.nodes().find(n => n.props['data-mc-chip-action'] !== undefined)
  assert.ok(chip, 'no snoozed chip button')
  click(chip)
  await p.run.flush()
  assert.equal(p.nodes().filter(n => n.props['data-mc-snoozed-row'] !== undefined).length, 1)
})

test('phone rules: 44 px menu rows, row heads, toggles; the landscape rules collapse the viewer chrome', async () => {
  const p = await mountPage({ narrow: true })
  const css = p.text(p.nodes().find(n => n.type === 'style') as HostNode)
  assert.match(css, /\[data-mc-rowhead\]\{min-height:44px/)
  assert.match(css, /\[data-mc-toggle\] button/)
  assert.match(css, /@media \(max-height:500px\)\{/)
  assert.match(css, /\[data-mc-vnarrow\] footer textarea/)
})
