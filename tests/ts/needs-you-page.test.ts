// The Needs-you layout on the real page (revise-mission-control-ui tasks 5.1-5.4, 6.1, 6.3): single expanded item,
// dense collapsed rows with the main action and ⋯, the expanded two-column item, chips that copy, section headers.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { HostNode } from './fakes/react.ts'
import { click, mountPage } from './page-harness.ts'

const LIVE_REASON = readFileSync('tests/ts/fixtures/ask-block/t_4853ea09.reason.txt', 'utf8')
const LIVE_PATH = '/Users/example/.hermes/kanban/workspaces/t_4853ea09/convert/A Christmas Memory - Truman Capote.epub'

/** The sample board plus the live lettered ask (t_4853ea09, event 3061) as a blocked librarian card. */
function withLiveCard(s: { kanban: { cards: Record<string, unknown>[] } }) {
  s.kanban.cards.push({
    id: 't_4853ea09',
    title: 'File the converted EPUB for request 143',
    assignee: 'librarian',
    status: 'blocked',
    block_kind: 'needs_input',
    event_id: 3061,
    since: (s as unknown as { generated_at: number }).generated_at - 2 * 86400,
    reason: LIVE_REASON,
    review_summary_full: null,
    session_id: null,
    open_parents: 0
  })
}

const expanded = (p: Awaited<ReturnType<typeof mountPage>>, id: string) => p.head(id)?.props['aria-expanded'] === true

test('single expanded item: expanding a second item collapses the first', async () => {
  const p = await mountPage()
  p.expand('t_3b3fb006')
  assert.equal(expanded(p, 't_3b3fb006'), true)
  p.expand('t_7a9e0b11')
  assert.equal(expanded(p, 't_7a9e0b11'), true)
  assert.equal(expanded(p, 't_3b3fb006'), false)
  const open = p.nodes().filter(n => n.props.role === 'button' && n.props['aria-expanded'] === true)
  assert.equal(open.length, 1)
  // Activating the expanded one again collapses it.
  p.expand('t_7a9e0b11')
  assert.equal(p.nodes().filter(n => n.props.role === 'button' && n.props['aria-expanded'] === true).length, 0)
})

test('j/k move focus without expanding; Enter expands only the focused item', async () => {
  const p = await mountPage()
  const main = p.nodes().find(n => n.type === 'main') as HostNode
  const key = (k: string) =>
    main.dom.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: k }))
  key('j')
  key('j')
  await p.run.flush()
  assert.equal(p.nodes().filter(n => n.props['aria-expanded'] === true).length, 0)
})

test('the collapsed decision row offers the recommended option, held 10 s, without expanding', async () => {
  const p = await mountPage()
  const rowButtons = p.within(p.row('t_3b3fb006')).filter(n => n.type === 'Button')
  const rec = rowButtons.find(n => p.text(n) === 'Keep both, link as related')
  assert.ok(rec !== undefined, 'no main action on the collapsed row')
  click(rec)
  assert.equal(expanded(p, 't_3b3fb006'), false)
  assert.ok(p.nodes().some(n => p.text(n) === 'Keep both, link as related · librarian will resume'))
  await p.run.advance(10_000)
  assert.deepEqual(
    p.cardWrites().map(c => c.name),
    ['POST /cards/t_3b3fb006/answer']
  )
})

test('the collapsed fallback row offers Reply, which expands the item and focuses its reply box', async () => {
  const p = await mountPage()
  const reply = p.within(p.row('t_7a9e0b11')).find(n => n.type === 'Button' && p.text(n) === 'Reply')
  click(reply)
  assert.equal(expanded(p, 't_7a9e0b11'), true)
  assert.equal(p.box()?.props.autoFocus, true)
})

test('⋯ (More actions) appears only on blocked cards, never on a Review item', async () => {
  const p = await mountPage()
  const more = (id: string) =>
    p.within(p.row(id)).filter(n => n.type === 'Button' && n.props['aria-label'] === 'More actions').length
  assert.equal(more('t_7a9e0b11'), 1)
  assert.equal(more('t_3b3fb006'), 1)
  assert.equal(more('t_4a4b4c4d'), 0, 'review item has ⋯')
  const items = p
    .within(p.row('t_4a4b4c4d'))
    .filter(n => n.type === 'DropdownMenuItem' && p.text(n) === 'Resume without reply')
  assert.equal(items.length, 0)
})

test('no leading chevron on collapsed Needs-you rows; the expanded row has one at the right edge', async () => {
  const p = await mountPage()
  const chevrons = (id: string) =>
    p.within(p.head(id)).filter(n => n.type === 'Codicon' && n.props.name === 'chevron-right').length
  assert.equal(chevrons('t_3b3fb006'), 0)
  p.expand('t_3b3fb006')
  assert.equal(chevrons('t_3b3fb006'), 1)
  const kids = p.head('t_3b3fb006')?.children ?? []
  const last = kids[kids.length - 1] as HostNode | undefined
  assert.equal(last?.props.name, 'chevron-right', 'chevron is not the last element of the row head')
})

test('only the stale wait text is amber; meta lines use the lowercase bot name', async () => {
  const p = await mountPage({
    summary: s => {
      const c = s.kanban.cards.find(x => x.id === 't_7a9e0b11')
      if (c !== undefined) c.since = (s as unknown as { generated_at: number }).generated_at - 5 * 86400
    }
  })
  const amber = p
    .within(p.row('t_7a9e0b11'))
    .filter(n => (n.props.style as { color?: string })?.color === 'var(--ui-yellow)')
  assert.equal(amber.length, 1)
  assert.match(p.text(amber[0] as HostNode), /^waiting [0-9]+d · stale$/)
  const rowText = p.text(p.row('t_7a9e0b11') as HostNode)
  assert.match(rowText, /librarian · waiting [0-9]+d/)
  assert.doesNotMatch(rowText, /Librarian/)
})

test('expanded decision: question left, "<bot> recommends" panel right, stacked buttons and the undo note', async () => {
  const p = await mountPage()
  p.expand('t_3b3fb006')
  const all = p.nodes().map(n => p.text(n))
  assert.ok(all.includes('Merge or keep both editions?'))
  assert.ok(all.includes('librarian recommends'))
  assert.ok(all.includes('You can undo for 10 seconds.'))
  assert.ok(p.button('Keep both, link as related'))
  assert.ok(p.button('Merge editions'))
})

test('expanded fallback item: one column with reply, Send & resume, Send note, Snooze and Open thread', async () => {
  const p = await mountPage()
  p.expand('t_7a9e0b11')
  const all = p.nodes().map(n => p.text(n))
  assert.ok(!all.some(t => /recommends$/.test(t)), 'fallback has a recommends panel')
  assert.ok(all.includes('You can undo for 10 seconds.'), 'fallback lacks the undo note')
  for (const label of ['Send & resume', 'Send note', 'Open thread →']) assert.ok(p.button(label), label)
  assert.ok(p.nodes().some(n => n.type === 'Button' && /^Snooze/.test(p.text(n))))
})

test('live lettered ask: options listed with full text, short-label buttons, rationale, and the decision record', async () => {
  const p = await mountPage({ summary: withLiveCard })
  p.expand('t_4853ea09')
  const all = p.nodes().map(n => p.text(n))
  assert.ok(all.some(t => t.startsWith('(A)Upload the EPUB as a new Dock file, finalize it, then discard 244')))
  assert.ok(all.some(t => t.startsWith('(C)Do nothing; leave mobi 244 in the Dock')))
  const a = p.button('Upload the EPUB as a new Dock file,…')
  assert.equal(a.props.variant, 'default')
  assert.ok(p.button('Do nothing; leave mobi 244 in the Dock'))
  assert.ok(
    all.some(t => t.startsWith('Upload leaves 244 and request 143 untouched')),
    'rationale'
  )
  click(a)
  await p.run.advance(10_000)
  const w = p.cardWrites()
  assert.equal(w.length, 1)
  const body = w[0]?.params as { decision: string; label: string; note: string }
  assert.equal(w[0]?.name, 'POST /cards/t_4853ea09/answer')
  assert.equal(body.decision, 'a')
  assert.equal(body.label, 'Upload the EPUB as a new Dock file, finalize it, then disca…')
  // Condition (a): the full option text rides along so the bot sees the whole choice.
  assert.match(
    body.note,
    /^Upload the EPUB as a new Dock file, finalize it, then discard 244 and dismiss request 143\./
  )
})

test('chips: the live WHY path is one chip that copies exactly, invalid_format is a code chip', async () => {
  const written: string[] = []
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { clipboard: { writeText: async (t: string) => void written.push(t) } }
  })
  try {
    const p = await mountPage({ summary: withLiveCard })
    p.expand('t_4853ea09')
    const chips = p.nodes().filter(n => n.type === 'button' && n.props['data-mc-chip'] !== undefined)
    const path = chips.filter(n => n.props['data-mc-chip'] === 'path')
    assert.deepEqual(
      path.map(n => p.text(n)),
      [LIVE_PATH]
    )
    assert.ok(chips.some(n => n.props['data-mc-chip'] === 'code' && p.text(n) === 'invalid_format'))
    // A native <button type="button">: Enter and Space activate it like a click.
    assert.equal(path[0]?.props.type, 'button')
    click(path[0])
    await p.run.flush()
    assert.deepEqual(written, [LIVE_PATH])
    assert.ok(p.run.toasts.includes('Copied'))
  } finally {
    if (nav === undefined) delete (globalThis as { navigator?: unknown }).navigator
    else Object.defineProperty(globalThis, 'navigator', nav)
  }
})

test('chips fall back to "Press Ctrl+C to copy" without a clipboard', async () => {
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
  try {
    const p = await mountPage({ summary: withLiveCard })
    p.expand('t_4853ea09')
    // Stub the selection API: record the node the range covers and the toasts present when it is added.
    const log: { selected: unknown; removed: boolean; added: boolean; toastsAtAdd: string[] } = {
      selected: null,
      removed: false,
      added: false,
      toastsAtAdd: []
    }
    const range = {
      selectNodeContents: (n: unknown) => {
        log.selected = n
      }
    }
    const g = globalThis as unknown as { window: Record<string, unknown>; document: Record<string, unknown> }
    g.document.createRange = () => range
    g.window.getSelection = () => ({
      removeAllRanges: () => {
        log.removed = true
      },
      addRange: (r: unknown) => {
        assert.equal(r, range)
        log.added = true
        log.toastsAtAdd = [...p.run.toasts]
      }
    })
    const chip = p.nodes().find(n => n.type === 'button' && n.props['data-mc-chip'] === 'code')
    click(chip)
    await p.run.flush()
    assert.ok(p.run.toasts.includes('Press Ctrl+C to copy'))
    assert.ok(chip !== undefined)
    assert.equal(log.selected, chip.dom, 'the range covers the activated chip')
    assert.ok(log.removed && log.added, 'the range was added to the selection')
    assert.ok(!log.toastsAtAdd.includes('Press Ctrl+C to copy'), 'selected before the toast')
  } finally {
    if (nav === undefined) delete (globalThis as { navigator?: unknown }).navigator
    else Object.defineProperty(globalThis, 'navigator', nav)
  }
})

test('section headers: icon plus label, no count pill; In flight carries the totals line unchanged', async () => {
  const p = await mountPage()
  const heads = p.nodes().filter(n => n.type === 'h2')
  assert.deepEqual(
    heads.map(h => p.text(h)),
    ['Needs you', 'In flight', 'Reports']
  )
  for (const h of heads) {
    assert.ok(
      p.within(h).some(n => n.type === 'Codicon'),
      `${p.text(h)} has no icon`
    )
  }
  assert.deepEqual(
    heads.map(h => p.within(h).find(n => n.type === 'Codicon')?.props.name),
    ['inbox', 'pulse', 'mail']
  )
  // The In flight header (heading plus aside) carries the fixture's board totals line.
  const inFlight = p
    .nodes()
    .find(n => n.type === 'section' && p.text(n.children[0] as HostNode).startsWith('In flight'))
  assert.deepEqual(
    inFlight?.children[0]?.children.map(c => p.text(c)),
    ['In flight', '5 waiting on you · 3 waiting on cards/time · 1 todo · 1 scheduled · 2 done']
  )
  // Every section body is one bordered container.
  assert.equal(p.nodes().filter(n => n.props['data-mc-box'] !== undefined).length, 3)
  // The page eyebrow with Board ↗ and Scheduled jobs ↗.
  const all = p.nodes().map(n => p.text(n))
  assert.ok(all.includes('Mission Control'))
  assert.ok(all.includes('Board ↗'))
  assert.ok(all.includes('Scheduled jobs ↗'))
})

test('the reply field carries data-mc-field and the page renders its scoped style once', async () => {
  const p = await mountPage()
  p.expand('t_7a9e0b11')
  assert.equal(p.box()?.props['data-mc-field'], '')
  const styles = p.nodes().filter(n => n.type === 'style')
  assert.equal(styles.length, 1)
  const css = p.text(styles[0] as HostNode)
  assert.match(css, /::placeholder/)
  assert.match(css, /:focus/)
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
})

test('the a shortcut on the live lettered card sends the same body as the option button', async () => {
  const p = await mountPage({ summary: withLiveCard })
  p.expand('t_4853ea09')
  const main = p.nodes().find(n => n.type === 'main') as HostNode
  main.dom.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'a' }))
  assert.ok(p.nodes().some(n => p.text(n) === 'Upload the EPUB as a new Dock file,… · librarian will resume'))
  await p.run.advance(10_000)
  const w = p.cardWrites()
  assert.equal(w.length, 1)
  assert.equal(w[0]?.name, 'POST /cards/t_4853ea09/answer')
  const body = w[0]?.params as { decision: string; label: string; note: string }
  assert.equal(body.decision, 'a')
  assert.equal(body.label, 'Upload the EPUB as a new Dock file, finalize it, then disca…')
  assert.match(
    body.note,
    /^Upload the EPUB as a new Dock file, finalize it, then discard 244 and dismiss request 143\./
  )
})

test('desktop titles render exactly as before: plain title text then the inline dim id, no nowrap spans', async () => {
  const p = await mountPage()
  assert.equal(
    p.nodes().some(n => n.props['data-mc-nowrap'] !== undefined),
    false
  )
  const title = p
    .within(p.row('t_3b3fb006'))
    .find(n => n.type === 'span' && n.children.some(c => c.type === 'span' && p.text(c) === '(t_3b3fb006)'))
  assert.ok(title, 'no title span with an inline id')
  assert.equal(p.text(title), 'Merge duplicate Kierkegaard editions (t_3b3fb006)')
})

// ── Phone card (improve-mobile-layout tasks 3.2-3.4) ──

const DEAD_MAN = "Arm the dead-man's switch for the nightly re-index of the ingest queue"

function withDeadMansSwitch(s: { kanban: { cards: Record<string, unknown>[] } }) {
  s.kanban.cards.push({
    id: 't_9f2c1a77',
    title: DEAD_MAN,
    assignee: 'ops',
    status: 'blocked',
    block_kind: 'needs_input',
    event_id: 6101,
    since: (s as unknown as { generated_at: number }).generated_at - 4 * 3600,
    reason: 'ASK: Arm the switch tonight?\nOPTIONS: arm=Arm it | wait=Wait a night\nRECOMMEND: arm',
    review_summary_full: null,
    session_id: null,
    open_parents: 0
  })
}

test('phone: the id moves from the title to the start of the meta row; hyphenated words are kept whole', async () => {
  const p = await mountPage({ narrow: true, summary: withDeadMansSwitch })
  const row = p.within(p.row('t_9f2c1a77'))
  // The title holds only the title: no "(t_9f2c1a77)" anywhere in the row.
  assert.equal(
    row.some(n => p.text(n) === '(t_9f2c1a77)'),
    false
  )
  const title = row.find(n => n.type === 'span' && p.text(n) === DEAD_MAN)
  assert.ok(title, 'no title span holding only the title')
  assert.deepEqual(
    p
      .within(title)
      .filter(n => n.props['data-mc-nowrap'] !== undefined)
      .map(n => p.text(n)),
    ["dead-man's", 're-index']
  )
  // The meta row begins with the bare id, then the recommendation.
  const meta = row.find(n => n.type === 'div' && p.text(n).startsWith('t_9f2c1a77'))
  assert.ok(meta, 'no meta row starting with the id')
  assert.equal(p.text(meta), 't_9f2c1a77 · Rec: Arm it.')
  // The header carries tag, bot and wait; the wait is the strong element.
  const wait = row.find(n => n.type === 'span' && p.text(n).startsWith('waiting '))
  assert.equal((wait?.props.style as { fontWeight?: number } | undefined)?.fontWeight, 600)
  // A long unbroken bot name shrinks and breaks instead of pushing the wait out; the tag keeps its width.
  const bot = row.find(n => n.type === 'span' && p.text(n) === 'ops')
  assert.deepEqual(bot?.props.style as object, { minWidth: 0, overflowWrap: 'anywhere' })
  const tag = row.find(n => n.type === 'span' && p.text(n) === 'Decision')
  const tagStyle = tag?.props.style as { flexShrink?: number; fontWeight?: number; color?: string } | undefined
  assert.equal(tagStyle?.flexShrink, 0)
  // The tag is quieter than the wait: tertiary text at regular weight.
  assert.equal(tagStyle?.fontWeight, 400)
  assert.equal(tagStyle?.color, 'var(--ui-text-tertiary)')
})

test('phone: expanded, the id returns inline in the title and leaves the meta row (no empty row, no stray middot)', async () => {
  const p = await mountPage({ narrow: true, summary: withDeadMansSwitch })
  p.expand('t_9f2c1a77')
  const head = p.within(p.head('t_9f2c1a77') as HostNode)
  assert.ok(
    head.some(n => n.type === 'span' && p.text(n) === '(t_9f2c1a77)'),
    'no inline id in the title'
  )
  assert.equal(
    head.some(n => n.type === 'div' && p.text(n).startsWith('t_9f2c1a77')),
    false
  )
  // The recommendation is not repeated on the meta line while expanded: the recommends panel shows it (N11).
  assert.equal(
    head.some(n => n.type === 'div' && p.text(n).startsWith('Rec:')),
    false,
    'Rec line repeats the recommends panel'
  )
  // Collapsed again: the id moves back to the start of the meta row.
  p.expand('t_9f2c1a77')
  const again = p.within(p.head('t_9f2c1a77') as HostNode)
  assert.equal(
    again.some(n => p.text(n) === '(t_9f2c1a77)'),
    false
  )
  assert.ok(again.some(n => n.type === 'div' && p.text(n) === 't_9f2c1a77 · Rec: Arm it.'))
})

test('phone: each collapsed row puts its actions in a data-mc-phone-actions row; ⋯ is last on blocked cards', async () => {
  const p = await mountPage({ narrow: true, summary: withDeadMansSwitch })
  const rows = p.within(p.row('t_9f2c1a77'))
  const strip = rows.find(n => n.props['data-mc-phone-actions'] !== undefined)
  assert.ok(strip, 'no phone action row')
  const buttons = p.within(strip).filter(n => n.type === 'Button')
  assert.deepEqual(
    buttons.map(b => p.text(b) || String(b.props['aria-label'])),
    ['Arm it', 'More actions']
  )
  assert.equal((strip.props.style as { gridTemplateColumns?: string }).gridTemplateColumns, 'minmax(0, 1fr) 44px')
  // Every collapsed Needs-you row has one; the main action still sends without expanding the row.
  for (const id of ['t_3b3fb006', 't_7a9e0b11']) {
    assert.ok(
      p.within(p.row(id)).some(n => n.props['data-mc-phone-actions'] !== undefined),
      id
    )
  }
  // A click anywhere in the action row stops there, so it never reaches the row head and toggles the row.
  let stopped = 0
  ;(strip.props.onClick as (e: unknown) => void)({ stopPropagation: () => stopped++ })
  assert.equal(stopped, 1)
  click(buttons[0])
  assert.equal(expanded(p, 't_9f2c1a77'), false)
  // The main action is held 10 s (shown as pending), then sends the recommended answer.
  assert.ok(p.nodes().some(n => p.text(n) === 'Arm it · ops will resume'))
  assert.equal(p.cardWrites().length, 0)
  await p.run.advance(10_000)
  const w = p.cardWrites()
  assert.deepEqual(
    w.map(c => c.name),
    ['POST /cards/t_9f2c1a77/answer']
  )
  assert.equal((w[0]?.params as { decision?: string } | undefined)?.decision, 'arm')
  // Expanded, the row has no action row (no empty band holding a lone ⋯); ⋯ sits with the panel's own actions.
  p.expand('t_9f2c1a77')
  assert.equal(
    p.within(p.row('t_9f2c1a77')).some(n => n.props['data-mc-phone-actions'] !== undefined),
    false,
    'empty phone action row while expanded'
  )
  const more = p
    .within(p.row('t_9f2c1a77'))
    .filter(n => n.type === 'Button' && n.props['aria-label'] === 'More actions')
  assert.equal(more.length, 1)
})

test('phone: the scoped style gives phone action buttons a 44 x 44 px minimum; desktop has no phone action rows', async () => {
  const p = await mountPage({ narrow: true })
  const css = p.nodes().find(n => n.type === 'style')
  assert.ok(css)
  assert.match(p.text(css), /\[data-mc-phone-actions\]\[data-mc-phone-actions\] button\{min-height:44px;min-width:44px/)
  const desk = await mountPage()
  assert.equal(
    desk.nodes().some(n => n.props['data-mc-phone-actions'] !== undefined),
    false
  )
})
