// The In-flight phone layout on the real page (improve-mobile-layout tasks 4.1-4.4): totals chips, labeled bot
// status, one "Scheduled jobs · <n>" heading, two-line job cards with LAST and NEXT; desktop unchanged.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatDayClock, formatRelativeNext } from '../../src/core/time.ts'
import type { HostNode } from './fakes/react.ts'
import { click, mountPage } from './page-harness.ts'

type Page = Awaited<ReturnType<typeof mountPage>>

const inFlight = (p: Page) =>
  p.nodes().find(n => n.type === 'section' && p.text(n.children[0] as HostNode).startsWith('In flight')) as HostNode

/** The row head (role=button) of a bot in the In-flight section. */
const botHead = (p: Page, bot: string) =>
  p.within(inFlight(p)).find(n => n.props.role === 'button' && p.text(n).startsWith(bot)) as HostNode

/** The whole row (data-mc-row) of a bot: its head plus, when expanded, its body. */
const botRow = (p: Page, bot: string) =>
  p.within(inFlight(p)).find(n => n.props['data-mc-row'] !== undefined && n.children[0] === botHead(p, bot)) as HostNode

const TOTALS = ['5 waiting on you', '3 waiting on cards/time', '1 todo', '1 scheduled', '2 done']

test('phone: the totals render as one chip per figure, same order and text as the desktop line', async () => {
  const p = await mountPage({ narrow: true })
  const grid = p.within(inFlight(p)).find(n => n.props['data-mc-chips'] !== undefined)
  assert.ok(grid, 'no chip grid')
  const chips = grid.children.filter(c => c.type === 'span')
  assert.deepEqual(
    chips.map(c => p.text(c)),
    TOTALS
  )
  // Only "waiting on you" is accent.
  assert.deepEqual(
    chips.map(c => (c.props.style as { color?: string }).color === 'var(--ui-accent)'),
    [true, false, false, false, false]
  )
})

test('desktop: the totals stay one middot line and no phone chips or job cards render', async () => {
  const p = await mountPage()
  const head = inFlight(p).children[0] as HostNode
  assert.deepEqual(
    head.children.map(c => p.text(c)),
    ['In flight', TOTALS.join(' · ')]
  )
  click(botHead(p, 'default'))
  assert.equal(
    p.nodes().some(n => n.props['data-mc-chips'] !== undefined || n.props['data-mc-job'] !== undefined),
    false
  )
  // The desktop expansion keeps the "Scheduled jobs" heading and one middot line per job.
  const texts = p.within(inFlight(p)).map(n => p.text(n))
  assert.ok(texts.includes('Scheduled jobs'))
  assert.ok(texts.some(t => t.startsWith('morning brief · ok · last checked ')))
})

test('phone: the bot head has no cron line and labels the scheduled figure; the chevron is strong', async () => {
  const p = await mountPage({ narrow: true })
  const lib = botHead(p, 'librarian')
  const text = p.text(lib)
  assert.match(text, /1 scheduled card/)
  assert.doesNotMatch(text, /\bjobs?\b|last checked/)
  const chevron = p.within(lib).find(n => n.type === 'Codicon' && n.props.name === 'chevron-right')
  assert.ok(chevron)
  assert.equal((chevron.props.style as { color?: string }).color, 'var(--ui-text-secondary)')
  assert.equal(chevron?.props.size, 14)
  const dot = p.within(lib).find(n => n.type === 'StatusDot')
  assert.ok(dot)
  assert.equal((dot.props.style as { width?: number }).width, 8)
  assert.equal(dot?.props.tone, 'muted')
})

test('phone: one "Scheduled jobs · <n>" heading, then every job with both LAST and NEXT, whatever its state', async () => {
  const p = await mountPage({ narrow: true })
  for (const [bot, n] of [
    ['default', 4],
    ['ops', 2]
  ] as const) {
    click(botHead(p, bot))
    const sheet = p.sheet()
    assert.ok(sheet, `${bot}: the row opens a sheet`)
    const texts = p.within(sheet).map(x => p.text(x))
    assert.ok(texts.includes(`Scheduled jobs · ${n}`), `${bot} heading`)
    assert.equal(texts.includes('Scheduled jobs'), false, `${bot}: the separate heading is gone`)
    const cards = p.within(sheet).filter(x => x.props['data-mc-job'] !== undefined)
    assert.equal(cards.length, n, bot)
    for (const c of cards) {
      const t = p.within(c).map(x => p.text(x))
      assert.ok(t.includes('Last') && t.includes('Next'), `${bot}: ${p.text(c)}`)
      const pill = p.within(c).find(x => x.props['data-tone'] !== undefined)
      assert.ok(pill, 'no status pill')
    }
  }
  // ops: the failing job is a bad (red) pill; the paused one is neutral with NEXT "Paused".
  click(botHead(p, 'ops'))
  const ops = p.within(p.sheet()).filter(x => x.props['data-mc-job'] !== undefined)
  const byName = (name: string) => ops.find(c => p.text(c).startsWith(name)) as HostNode
  const tone = (c: HostNode) => p.within(c).find(x => x.props['data-tone'] !== undefined)?.props['data-tone']
  assert.equal(tone(byName('infra scout')), 'bad')
  assert.equal(tone(byName('disk watch')), 'neutral')
  assert.match(p.text(byName('disk watch')), /NextPaused$/)
})

test('phone: each job card pairs LAST and NEXT with the right values, and its pill text, tone and dot match its state', async () => {
  const p = await mountPage({ narrow: true })
  // The page renders with the real clock and the host time zone (tests/fixtures/summary.sample.json). The fixture's
  // next runs are in the past against the real clock, so most NEXT fields fall back to the day-prefixed clock.
  const now = Math.floor(Date.now() / 1000)
  const at = (sec: number) => formatDayClock(sec, now)
  // NEXT is relative when the run is ahead of the clock, else the clock (past fixtures).
  const nxt = (sec: number) => formatRelativeNext(sec, now) ?? at(sec)
  const cards: HostNode[] = []
  for (const bot of ['default', 'ops']) {
    click(botHead(p, bot))
    cards.push(...p.within(p.sheet()).filter(x => x.props['data-mc-job'] !== undefined))
  }
  const card = (name: string) => {
    const c = cards.find(x => p.text(x).startsWith(name))
    assert.ok(c, name)
    const field = (label: string) => {
      const f = p
        .within(c)
        .find(x => x.type === 'span' && x.children.length === 2 && p.text(x.children[0] as HostNode) === label)
      assert.ok(f, `${name}: no ${label} field`)
      return p.text(f.children[1] as HostNode)
    }
    const pill = p.within(c).find(x => x.props['data-tone'] !== undefined)
    assert.ok(pill, `${name}: no pill`)
    const dot = pill.children[0] as HostNode
    const ds = dot.props.style as { width?: number; height?: number; background?: string }
    return {
      last: field('Last'),
      next: field('Next'),
      pill: p.text(pill),
      tone: pill.props['data-tone'],
      dot: [ds.width, ds.height, ds.background]
    }
  }
  const green = [6, 6, 'var(--ui-green)']
  const red = [6, 6, 'var(--ui-red)']
  const grey = [6, 6, 'var(--ui-text-quaternary)']
  assert.deepEqual(card('morning brief'), {
    last: at(1796212803),
    next: nxt(1796299200),
    pill: 'ok',
    tone: 'ok',
    dot: green
  })
  assert.deepEqual(card('hourly digest'), {
    last: at(1796180400),
    next: nxt(1796212800),
    pill: 'ok',
    tone: 'ok',
    dot: green
  })
  assert.deepEqual(card('weekly review'), {
    last: at(1796047200),
    next: nxt(1796652000),
    pill: 'delivery failed',
    tone: 'bad',
    dot: red
  })
  assert.deepEqual(card('infra scout'), {
    last: at(1796187600),
    next: nxt(1796202000),
    pill: 'failed',
    tone: 'bad',
    dot: red
  })
  // Disabled with a failed last run: the pill reads paused (neutral), NEXT "Paused".
  assert.deepEqual(card('one-off reminder'), {
    last: at(1796144401),
    next: 'Paused',
    pill: 'paused',
    tone: 'neutral',
    dot: grey
  })
  assert.deepEqual(card('disk watch'), { last: 'Never', next: 'Paused', pill: 'paused', tone: 'neutral', dot: grey })
})

test('phone: a bot with no jobs shows its gap text instead of a heading', async () => {
  const p = await mountPage({ narrow: true })
  click(botHead(p, 'dev'))
  const texts = p.within(p.sheet()).map(x => p.text(x))
  assert.ok(texts.includes('no scheduled jobs'))
  assert.equal(
    texts.some(t => t.startsWith('Scheduled jobs')),
    false
  )
})

test('phone: an unreadable cron profile that still carries jobs shows "job state unavailable" and no job cards', async () => {
  const p = await mountPage({
    narrow: true,
    summary: s => {
      const cron = (s as unknown as { cron: { profile: string; state: string; jobs: unknown[] }[] }).cron
      const ops = cron.find(c => c.profile === 'ops')
      assert.ok(ops && ops.jobs.length > 0, 'fixture ops profile has jobs')
      ops.state = 'unreadable'
    }
  })
  click(botHead(p, 'ops'))
  const row = p.sheet() as HostNode
  const texts = p.within(row).map(x => p.text(x))
  assert.ok(texts.includes('job state unavailable'))
  assert.equal(
    texts.some(t => t.startsWith('Scheduled jobs')),
    false
  )
  assert.equal(
    p.within(row).some(x => x.props['data-mc-job'] !== undefined),
    false
  )
})
