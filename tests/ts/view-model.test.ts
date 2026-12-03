// The six fixes on the round-2 mockups (design D2, DONE MEANS 5), tested on the pure view-model functions the
// components render from, plus static checks that the components actually use them.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseAskBlock } from '../../src/core/ask-block.ts'
import { cardItemCount } from '../../src/core/classify.ts'
import { guardStateResponse, guardSummary } from '../../src/core/guards.ts'
import type { GatewaySnapshot, PageModel, StateSource, SummarySource } from '../../src/core/page-model.ts'
import { buildPage, pageStrings } from '../../src/core/page-model.ts'
import { formatClock } from '../../src/core/time.ts'
import { enT } from '../../src/core/translate.ts'
import type { Summary } from '../../src/core/types.ts'
import {
  decisionButtons,
  hasApproveWithNote,
  navLabel,
  noteGating,
  ROW_TOKENS,
  replyBoxInitialState,
  reviewButtons,
  rowTreatment
} from '../../src/core/view-model.ts'
import { readJson, report, waiting } from './helpers.ts'

const uiSource = (f: string) => readFileSync(`src/ui/${f}`, 'utf8')

function fixturePage(over: { gateway?: GatewaySnapshot; tz?: string } = {}): PageModel {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value as Summary
  const state = guardStateResponse(readJson('tests/fixtures/state.sample.json')).value
  const now = summary.generated_at
  const gateway: GatewaySnapshot = over.gateway ?? {
    at: now,
    profiles: [
      {
        profile: 'default',
        ok: true,
        error: null,
        lastGoodAt: now,
        reports: [
          report({
            profile: 'default',
            session_id: 's_brief',
            job_name: 'Daily Executive Briefing',
            delivered_at: now - 5 * 3600
          }),
          report({
            profile: 'default',
            session_id: 's_weekly',
            job_name: 'Weekly review',
            delivered_at: now - 4 * 86400,
            unread: false
          })
        ],
        waiting: []
      },
      {
        profile: 'ops',
        ok: true,
        error: null,
        lastGoodAt: now,
        reports: [],
        waiting: [
          waiting({
            profile: 'ops',
            session: {
              id: 's_live_9',
              title: 'Deploy',
              source: 'desktop',
              status: 'waiting',
              last_active: now - 600,
              started_at: now - 900
            },
            approvals: [
              {
                request_id: 'r1',
                command: 'rm -rf /tmp/x',
                description: 'cleanup',
                choices: ['once', 'deny'],
                allow_permanent: false
              }
            ]
          })
        ]
      },
      { profile: 'librarian', ok: false, error: 'down', lastGoodAt: now - 3 * 3600, reports: [], waiting: [] }
    ]
  }
  const summarySrc: SummarySource = { ok: true, summary, at: now }
  const stateSrc: StateSource = { ok: true, response: state }
  return buildPage({
    now,
    tz: over.tz ?? 'America/Chicago',
    summary: summarySrc,
    state: stateSrc,
    gateway,
    lastVisitAt: state.state.last_visit_at,
    filter: { bot: null, query: '' }
  })
}

test('mockup fix 1: one button per option, recommended filled, Approve only for yes/no', () => {
  const either = parseAskBlock(
    'ASK: Merge or keep both editions?\nOPTIONS: keep-both=Keep both | merge=Merge editions\nRECOMMEND: keep-both'
  )
  const b = decisionButtons(either)
  assert.deepEqual(
    b.map(x => [x.label, x.variant]),
    [
      ['Keep both', 'default'],
      ['Merge editions', 'outline']
    ]
  )
  assert.ok(!b.some(x => x.label === 'Approve' || x.label === 'Decline'))
  assert.equal(hasApproveWithNote(either), false)

  const four = parseAskBlock('ASK: Which?\nOPTIONS: a=A | b=B | c=C | d=D\nRECOMMEND: c')
  assert.deepEqual(
    decisionButtons(four).map(x => x.variant),
    ['outline', 'outline', 'default', 'outline']
  )

  const yn = parseAskBlock('ASK: Run the trace on the next ingest?\nRECOMMEND: yes')
  assert.deepEqual(
    decisionButtons(yn).map(x => [x.label, x.variant, x.decision]),
    [
      ['Approve', 'default', 'yes'],
      ['Decline', 'outline', 'no']
    ]
  )
  assert.equal(hasApproveWithNote(yn), true)

  // No parsable ask: reason, reply box, Open thread; no decision buttons at all.
  assert.deepEqual(decisionButtons(parseAskBlock('Preview done, awaiting approval per group.')), [])
  assert.deepEqual(decisionButtons(parseAskBlock('ASK: What should the cutoff be?')), [])

  // Review: Accept filled when recommended, Request changes outlined.
  assert.deepEqual(
    reviewButtons('accept').map(x => [x.label, x.variant]),
    [
      ['Accept', 'default'],
      ['Request changes', 'outline']
    ]
  )
  // The component renders these (no hand-made Approve button in the decision panel).
  const src = uiSource('needs-you.tsx')
  assert.match(src, /decisionButtons\(/)
  assert.match(src, /reviewButtons\(/)
  assert.doesNotMatch(src, /t\('actions\.approve'\)/)
})

test("mockup fix 2: totals split, never bare 'blocked', waiting-on-you == Needs-you card count", () => {
  const m = fixturePage()
  assert.ok(m.totals !== null)
  const totals = m.totals as string
  const cards = cardItemCount(m.classified.needsYou)
  assert.match(totals, new RegExp(`^${cards} waiting on you · \\d+ waiting on cards/time`))
  assert.equal(cards, m.needsYou.filter(i => i.item.kind === 'decision' || i.item.kind === 'review').length)
  for (const s of pageStrings(m)) assert.doesNotMatch(s, /\bblocked\b/i, s)
  assert.doesNotMatch(totals, /unclassified/i)
  // Per-bot "N waiting on you" links add up to the visible Needs-you items that have a bot.
  const linkSum = m.bots.reduce((n, b) => n + b.waitingOnYou, 0)
  assert.equal(linkSum, m.classified.needsYou.filter(i => i.bot !== null).length)
  // Snoozed card items are not "waiting on you"; they show as "<n> snoozed".
  const snoozedCards = cardItemCount(m.classified.snoozed)
  // (The fixture has a source gap, so the line ends with the not-complete label.)
  if (snoozedCards > 0) assert.match(totals, new RegExp(`${snoozedCards} snoozed( · Counts may be incomplete\\.)?$`))
})

test('mockup fix 3: report reply box starts empty with placeholder only', () => {
  const box = replyBoxInitialState()
  assert.deepEqual(box, { value: '', showSend: false })
  assert.equal(enT('reports.replyPlaceholder', 'default'), 'Reply to default…')
  assert.equal(enT('reports.continueWith', 'default'), 'Continue with default')
  assert.equal(noteGating(box.value).showSend, false)
  // Both reply boxes start from replyBoxInitialState(), and Send is gated on typed text.
  // (The decision/review notes are page-level drafts, shared with the `a` shortcut, starting from the same value.)
  assert.match(uiSource('reports.tsx'), /useState\(replyBoxInitialState\(\)\.value\)/)
  assert.match(uiSource('needs-you.tsx'), /ctl\.draft\(vm\.key\)/)
  assert.match(uiSource('page.tsx'), /drafts\.get\(key\) \?\? replyBoxInitialState\(\)\.value/)
  for (const f of ['reports.tsx', 'needs-you.tsx']) assert.match(uiSource(f), /gate\.showSend/, f)
})

test('mockup fix 4: Approve with note gated on typed text with helper text', () => {
  for (const empty of ['', '   ', '\n\t ']) {
    const g = noteGating(empty)
    assert.equal(g.approveWithNote, false)
    assert.equal(g.helper, 'Type a note to enable')
    assert.equal(g.showSend, false)
    assert.equal(g.note, null)
  }
  const g = noteGating('  ok, but keep the audiobook edition separate ')
  assert.equal(g.approveWithNote, true)
  assert.equal(g.helper, null)
  assert.equal(g.showSend, true)
  assert.equal(g.note, 'ok, but keep the audiobook edition separate')
  const src = uiSource('needs-you.tsx')
  assert.match(src, /disabled=\{!gate\.approveWithNote/)
  assert.match(src, /gate\.helper/)
})

test('mockup fix 5: focus and expanded treatments differ', () => {
  const focused = rowTreatment({ focused: true, keyboard: true, expanded: false })
  assert.deepEqual([focused.leftBar, focused.ring, focused.tint, focused.chevron], [true, true, false, 0])
  assert.equal(focused.style.boxShadow, ROW_TOKENS.bar)
  assert.equal(focused.style.background, 'transparent')

  const expanded = rowTreatment({ focused: false, keyboard: true, expanded: true })
  assert.deepEqual([expanded.leftBar, expanded.ring, expanded.tint, expanded.chevron], [false, false, true, 90])
  assert.equal(expanded.style.boxShadow, 'none')
  assert.equal(expanded.style.background, ROW_TOKENS.tint)

  const both = rowTreatment({ focused: true, keyboard: true, expanded: true })
  assert.deepEqual([both.leftBar, both.ring, both.tint, both.chevron], [true, true, true, 90])
  // Distinguishable: different properties carry each state.
  assert.notEqual(both.style.boxShadow, 'none')
  assert.equal(both.style.background, ROW_TOKENS.tint)
  assert.notEqual(ROW_TOKENS.bar, ROW_TOKENS.tint)

  // Focus ring and bar show on keyboard use only.
  const pointer = rowTreatment({ focused: true, keyboard: false, expanded: false })
  assert.deepEqual([pointer.leftBar, pointer.ring], [false, false])

  // Theme variables only.
  for (const v of Object.values(ROW_TOKENS)) assert.match(v, /var\(--ui-[a-z-]+\)/)
  assert.match(uiSource('parts.tsx'), /rowTreatment\(/)
})

test('mockup fix 6: one 12-hour time format everywhere', () => {
  const clock = /\b(\d{1,2}):(\d{2})\b(\s*(AM|PM))?/g
  for (const tz of ['America/Chicago', 'Europe/Berlin', 'Asia/Tokyo']) {
    const m = fixturePage({ tz })
    const strings = pageStrings(m)
    let found = 0
    for (const s of strings) {
      for (const hit of s.matchAll(clock)) {
        found++
        assert.ok(hit[4] === 'AM' || hit[4] === 'PM', `no AM/PM in "${s}"`)
        const h = Number(hit[1])
        assert.ok(h >= 1 && h <= 12, `24-hour or zero hour in "${s}"`)
        assert.doesNotMatch(hit[1] ?? '', /^0/, `leading zero in "${s}"`)
      }
    }
    assert.ok(found >= 5, `only ${found} clock times rendered`)
  }
  // Every hour of a day, in three zones: always "h:mm AM|PM".
  const base = 1796160000
  for (let i = 0; i < 48; i++) {
    for (const tz of ['America/Chicago', 'UTC', 'Asia/Kolkata']) {
      const s = formatClock(base + i * 1800, base, tz)
      assert.match(s, /(^|\s)([1-9]|1[0-2]):[0-5]\d (AM|PM)$/, s)
    }
  }
  // No component formats time on its own.
  for (const f of readdirSync('src/ui')) {
    const src = uiSource(f)
    assert.doesNotMatch(src, /toLocale(Time|Date)?String|Intl\.DateTimeFormat|getHours\(/, f)
  }
})

test('nav label carries the count only when > 0', () => {
  assert.equal(navLabel(0), 'Mission Control')
  assert.equal(navLabel(3), 'Mission Control · 3')
})
