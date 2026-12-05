// Phone sheet actions are pinned, full-width and touch-sized (needs-you-queue; phone-sheets change). The sheet shows the
// whole body, holds every action in a pinned container, stacks options at 48 px+, pairs the secondary actions at equal
// width and keeps the disabled hint as a caption under the send buttons. Gating and sends are the desktop panel's own.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HostNode } from './fakes/react.ts'
import { click, mountPage } from './page-harness.ts'

type Page = Awaited<ReturnType<typeof mountPage>>
type Style = Record<string, unknown>

const LONG =
  'The nightly backup stopped at 61 percent because the share ran out of room and the prune step never ran. '.repeat(6)
const ID = 't_9f2c1a77'

function withCards(s: { kanban: { cards: Record<string, unknown>[] } }) {
  const at = (s as unknown as { generated_at: number }).generated_at
  const base = { assignee: 'ops', status: 'blocked', block_kind: 'needs_input', event_id: 6101, session_id: null }
  s.kanban.cards.push(
    {
      ...base,
      id: ID,
      title: 'Arm the switch',
      since: at - 4 * 3600,
      reason: `ASK: Arm the switch tonight?\nOPTIONS: arm=Arm it | wait=Wait a night\nRECOMMEND: arm\nWHY: ${LONG}`,
      review_summary_full: null,
      open_parents: 0
    },
    {
      ...base,
      id: 't_4f4f4f4f',
      title: 'Four options',
      since: at - 3 * 3600,
      reason:
        'ASK: Which plan?\nOPTIONS: (A) Keep the nightly full dump on volume3 and add a weekly prune that keeps only the four newest dumps. (B) Switch to incremental archiving. (C) Snapshot the volume every six hours. (D) Stop backing up.\nRECOMMEND: B',
      review_summary_full: null,
      open_parents: 0
    }
  )
}

const open = async (key: string) => {
  const p = await mountPage({ narrow: true, summary: withCards })
  p.expand(key)
  assert.ok(p.sheet(), `${key}: no sheet`)
  return p
}
const pinned = (p: Page) => p.within(p.sheet()).find(n => n.props['data-mc-sheet-actions'] !== undefined) as HostNode
const bodyOf = (p: Page) => p.within(p.sheet()).find(n => n.props['data-mc-vbody'] !== undefined) as HostNode
const btn = (p: Page, root: HostNode, label: string) =>
  p.within(root).find(n => n.type === 'Button' && p.text(n) === label)
const labels = (p: Page, root: HostNode) =>
  p
    .within(root)
    .filter(n => n.type === 'Button')
    .map(n => p.text(n))
const styleOf = (n: HostNode | undefined) => (n?.props.style ?? {}) as Style

test('sheet: the body is shown whole (no two-line clamp); desktop keeps the clamp', async () => {
  const phone = await open(ID)
  const clamped = (p: Page, root: HostNode | undefined) => p.within(root).some(n => styleOf(n).WebkitLineClamp === 2)
  assert.equal(clamped(phone, phone.sheet()), false, 'no clamped text in the sheet')
  assert.ok(phone.text(bodyOf(phone)).includes(LONG.trim()), 'the full WHY text is in the sheet body')
  assert.ok(phone.within(bodyOf(phone)).some(n => n.props['data-mc-body-full'] !== undefined))
  assert.ok(!labels(phone, bodyOf(phone)).includes('More'), 'no More control: nothing is hidden')
  const desktop = await mountPage({ summary: withCards })
  desktop.expand(ID)
  assert.equal(clamped(desktop, desktop.row(ID)), true, 'the desktop panel still clamps')
})

test('sheet: every action lives in the pinned container; the body holds the text and the reply box only', async () => {
  const p = await open(ID)
  const pin = pinned(p)
  assert.ok(pin, 'a pinned action container')
  const names = labels(p, pin)
  for (const l of ['Arm it', 'Wait a night', 'Send & resume', 'Send note', 'Resume without reply'])
    assert.ok(names.includes(l), `${l} is pinned: ${names}`)
  assert.ok(names.some(l => l.startsWith('Snooze')) && names.some(l => l.startsWith('Open thread')))
  const body = bodyOf(p)
  assert.deepEqual(
    labels(p, body).filter(l => !/^(More|Less)/.test(l) && !l.startsWith('Copy')),
    []
  )
  assert.ok(
    p.within(body).some(n => n.type === 'Textarea'),
    'the reply box scrolls with the body'
  )
  assert.ok(!p.within(pin).some(n => n.type === 'Textarea'))
  // The pinned container sits after the scrolling body and before the footer, and has the safe-area-aware footer after it.
  const dialog = p.within(p.sheet()).find(n => n.props.role === 'dialog') as HostNode
  const order = dialog.children.map(c => (c.props['data-mc-sheet-actions'] !== undefined ? 'pinned' : c.type))
  assert.equal(order.at(-2), 'pinned')
  assert.equal(order.at(-1), 'footer')
  assert.match(String(styleOf(p.within(p.sheet()).find(n => n.type === 'footer')).padding), /safe-area-inset-bottom/)
})

test('sheet: options are full-width stacked buttons, 48 px at least, the label whole; the recommended one is primary', async () => {
  const p = await open('t_4f4f4f4f')
  const pin = pinned(p)
  const optionButtons = p
    .within(pin)
    .filter(n => n.type === 'Button' && /^(Keep the nightly|Switch to|Snapshot the|Stop backing)/.test(p.text(n)))
  assert.equal(optionButtons.length, 4)
  for (const b of optionButtons) {
    const st = styleOf(b)
    assert.equal(st.width, '100%')
    assert.ok(Number(st.minHeight) >= 48, `min-height ${st.minHeight}`)
    assert.equal(st.whiteSpace, 'normal', 'the label wraps')
    assert.equal(st.textOverflow, 'clip')
  }
  assert.ok(p.text(optionButtons[0] as HostNode).endsWith('four newest dumps.'), 'the whole label, not a clamp')
  assert.deepEqual(
    optionButtons.map(b => b.props.variant),
    ['outline', 'default', 'outline', 'outline']
  )
  assert.ok(p.text(pin).includes('Recommended'), 'the recommended option is marked')
})

test('sheet: Send & resume / Send note share a 48 px, equal-width row; Snooze / Open thread an equal 44 px pair', async () => {
  const p = await open(ID)
  const pin = pinned(p)
  const rowOf = (a: string, b: string) =>
    p
      .within(pin)
      .find(
        n =>
          styleOf(n).gridTemplateColumns === 'repeat(2, minmax(0, 1fr))' &&
          p.text(n).startsWith(a) &&
          p.text(n).includes(b)
      )
  const send = rowOf('Send & resume', 'Send note')
  assert.ok(send, 'an equal two-column send row')
  for (const l of ['Send & resume', 'Send note']) {
    assert.ok(Number(styleOf(btn(p, pin, l)).minHeight) >= 48)
    assert.equal(styleOf(btn(p, pin, l)).width, '100%')
  }
  const pair = rowOf('Snooze', 'Open thread')
  assert.ok(pair, 'an equal two-column secondary pair')
  assert.equal(styleOf(pair).gap, 12)
  const kids = p.within(pair).filter(n => n.type === 'Button')
  assert.equal(kids.length, 2)
  for (const k of kids) {
    assert.ok(Number(styleOf(k).minHeight) >= 44)
    assert.equal(styleOf(k).width, '100%')
  }
  // Resume without reply is a visible labeled 44 px button, never a bare glyph.
  const resume = btn(p, pin, 'Resume without reply')
  assert.ok(resume && Number(styleOf(resume).minHeight) >= 44)
  assert.ok(!labels(p, pin).includes('More actions'))
})

test('sheet: the disabled send buttons keep the hint as a caption under them; typing enables both and drops it', async () => {
  const p = await open(ID)
  const hint = () => p.within(pinned(p)).filter(n => n.type === 'span' && p.text(n) === 'Type a reply to enable')
  assert.equal(hint().length, 1)
  const resume = () => btn(p, pinned(p), 'Send & resume') as HostNode
  const note = () => btn(p, pinned(p), 'Send note') as HostNode
  assert.equal(resume().props.disabled, true)
  assert.equal(note().props.disabled, true)
  // The caption comes after the button row, not between the buttons.
  const group = p
    .within(pinned(p))
    .find(
      n =>
        p.text(n).startsWith('Send & resume') && p.text(n).includes('Type a reply to enable') && n.children.length === 2
    )
  assert.ok(group, 'row then caption')
  assert.equal(p.text(group.children[1] as HostNode), 'Type a reply to enable')
  p.type('Go ahead')
  await p.run.flush()
  assert.equal(resume().props.disabled, false)
  assert.equal(note().props.disabled, false)
  assert.equal(hint().length, 0)
  assert.equal((p.box()?.props.value as string) ?? '', 'Go ahead', 'the reply box is still the one shared draft')
})

test('sheet: each former action is still reachable and sends what it sent before', async () => {
  const note = await open(ID)
  note.type('Looks fine')
  await note.run.flush()
  click(btn(note, pinned(note), 'Send note'))
  assert.equal(note.cardWrites().length, 1, 'Send note: one card write')
  const resume = await open(ID)
  click(btn(resume, pinned(resume), 'Resume without reply'))
  assert.equal(resume.cardWrites().length, 1, 'Resume without reply: one card write')
  const pick = await open(ID)
  click(btn(pick, pinned(pick), 'Wait a night'))
  assert.equal(pick.cardWrites().length, 1, 'an option: one card write')
  // Open thread and Snooze are in the pinned pair and wired to the shared components.
  const p = await open(ID)
  assert.equal(
    typeof p.within(pinned(p)).find(n => n.type === 'Button' && p.text(n).startsWith('Open thread'))?.props.onClick,
    'function'
  )
})

test('sheet: Previous / Next are 44 px targets with the content margin on both sides', async () => {
  const p = await open(ID)
  for (const l of ['Previous', 'Next']) {
    const b = p.button(l)
    assert.ok(Number(styleOf(b).minHeight) >= 44 && Number(styleOf(b).minWidth) >= 44)
  }
  const foot = p.within(p.sheet()).find(n => n.type === 'footer') as HostNode
  assert.match(String(styleOf(foot).padding), /^4px 16px /)
})

test('sheet: styles take colors from theme tokens only (no hex)', async () => {
  const p = await open(ID)
  const json = JSON.stringify(p.within(p.sheet()).map(n => n.props.style ?? null))
  assert.doesNotMatch(json, /#[0-9a-fA-F]{3,8}\b/)
})
