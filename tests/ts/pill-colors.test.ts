// Needs-you type pills are color-coded by kind (needs-you-queue "Type pills are color-coded by kind"): one distinct
// style per kind from one map, theme tokens only, red for Failed only, amber never, the label always shown.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PILL_TOKEN, type PillKind, pillStyle } from '../../src/ui/styles.ts'
import type { HostNode } from './fakes/react.ts'
import { click, mountPage } from './page-harness.ts'

const KINDS: PillKind[] = ['decision', 'approval', 'clarify', 'review', 'failed']
const styleText = (k: PillKind, phone = false) => JSON.stringify(pillStyle(k, phone))

test('pills: every kind has a distinct style, desktop and phone', () => {
  for (const phone of [false, true]) assert.equal(new Set(KINDS.map(k => styleText(k, phone))).size, KINDS.length)
})

test('pills: Failed is the only kind that uses red; no pill uses the stale (amber) token; no hex literals', () => {
  for (const k of KINDS) {
    const css = styleText(k)
    assert.equal(css.includes('--ui-yellow'), false, `${k} uses amber`)
    assert.equal(/#[0-9a-f]{3,8}\b/i.test(css), false, `${k} has a hex literal`)
    assert.equal(css.includes('--ui-red'), k === 'failed' || k === 'approval', `${k} red use`)
  }
  assert.equal(PILL_TOKEN.failed, 'var(--ui-red)')
  assert.equal(PILL_TOKEN.decision, 'var(--ui-accent)')
  assert.equal(PILL_TOKEN.review, 'var(--ui-green)')
  assert.equal(PILL_TOKEN.clarify, null)
  // Approval is a mix of accent and red, never the plain red token.
  assert.notEqual(PILL_TOKEN.approval, 'var(--ui-red)')
  assert.match(PILL_TOKEN.approval ?? '', /^color-mix\(in srgb, var\(--ui-accent\)/)
})

test('pills: tinted kinds use a ~12% tint, a 35% border and a 4px radius like the old tag', () => {
  for (const k of KINDS.filter(x => PILL_TOKEN[x] !== null)) {
    const st = pillStyle(k)
    assert.match(String(st.background), / 12%, transparent\)$/)
    assert.match(String(st.border), /^1px solid color-mix\(.* 35%, transparent\)$/)
    assert.equal(st.borderRadius, 4)
  }
})

const pills = (p: Awaited<ReturnType<typeof mountPage>>, label: string) =>
  p
    .nodes()
    .filter(
      n =>
        n.type === 'span' &&
        p.text(n) === label &&
        (n.props.style as { borderRadius?: number } | undefined)?.borderRadius === 4
    )

test('pills: list row (desktop) carries the kind style and keeps its label', async () => {
  const p = await mountPage()
  const found = pills(p, 'Decision')
  assert.ok(found.length > 0, 'no Decision pill')
  for (const n of found) assert.deepEqual(n.props.style, pillStyle('decision'))
})

test('pills: phone list row and sheet header use the phone variant of the same kind color', async () => {
  const p = await mountPage({ narrow: true })
  const row = pills(p, 'Decision')
  assert.ok(row.length > 0, 'no phone Decision pill')
  for (const n of row) assert.deepEqual(n.props.style, pillStyle('decision', true))
  p.expand('t_3b3fb006')
  const sheet = p.sheet() as HostNode
  const inSheet = p.within(sheet).filter(n => n.type === 'span' && p.text(n) === 'Decision')
  assert.ok(inSheet.length > 0, 'no pill in the sheet header')
  for (const n of inSheet) assert.deepEqual(n.props.style, pillStyle('decision', true))
})

test('pills: Snoozed rows show the kind pill with the label', async () => {
  const p = await mountPage({
    state: s => {
      s.state.snoozes = [{ key: 'card:t_3b3fb006', until: Math.floor(Date.now() / 1000) + 86400 }]
    }
  })
  click(p.button('Show snoozed (1)'))
  await p.run.flush()
  const row = p.nodes().find(n => n.props['data-mc-snoozed-row'] !== undefined) as HostNode
  const pill = p.within(row).find(n => n.props['data-mc-pill'] === 'decision')
  assert.ok(pill, 'no pill in the snoozed row')
  assert.equal(p.text(pill), 'Decision')
  assert.deepEqual(pill.props.style, pillStyle('decision'))
})
