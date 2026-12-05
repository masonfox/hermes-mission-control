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
  decisionStatusText,
  decisionText,
  hasApproveWithNote,
  navLabel,
  noteGating,
  predictedStatus,
  REC_DISPLAY,
  ROW_TOKENS,
  recommendationDisplay,
  replyBoxInitialState,
  resumeCorrectionText,
  resumeStatusText,
  reviewButtons,
  reviewStatusText,
  rowMainAction,
  rowMenu,
  rowMeta,
  rowTreatment,
  sendButtons
} from '../../src/core/view-model.ts'
import { cronProfile, job, NOW, readJson, report, waiting } from './helpers.ts'

const uiSource = (f: string) => readFileSync(`src/ui/${f}`, 'utf8')

function fixturePage(
  over: { gateway?: GatewaySnapshot; tz?: string; query?: string; narrow?: boolean } = {}
): PageModel {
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
    filter: { bot: null, query: over.query ?? '' },
    narrow: over.narrow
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
  assert.match(uiSource('report-viewer.tsx'), /useState\(replyBoxInitialState\(\)\.value\)/)
  assert.match(uiSource('needs-you.tsx'), /ctl\.draft\(vm\.key\)/)
  assert.match(uiSource('page.tsx'), /drafts\.get\(key\) \?\? replyBoxInitialState\(\)\.value/)
  // The report box shows Send once text is typed; Needs-you send buttons are always shown and gated (sendButtons).
  assert.match(uiSource('report-viewer.tsx'), /gate\.showSend/)
  assert.match(uiSource('needs-you.tsx'), /sendButtons\(text, /)
  assert.match(uiSource('needs-you.tsx'), /disabled=\{send\.resume\.disabled/)
})

test('mockup fix 4: Approve with note gated on typed text with helper text', () => {
  for (const empty of ['', '   ', '\n\t ']) {
    const g = noteGating(empty)
    assert.equal(g.approveWithNote, false)
    assert.equal(g.helper, 'Type a reply to enable')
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

// ── Resume actions (revise-mission-control-ui task 3.2) ──

test('resumeStatusText: the held message names the resulting status', () => {
  assert.equal(resumeStatusText('resume', 'librarian', 0), 'Sent · librarian will resume')
  assert.equal(resumeStatusText('resume', 'librarian', 1), 'Sent · back to todo, waits on 1 card')
  assert.equal(resumeStatusText('resume', 'librarian', 2), 'Sent · back to todo, waits on 2 cards')
  assert.equal(resumeStatusText('note', 'librarian', 3), 'Sent · stays blocked')
  assert.equal(resumeStatusText('resume-only', 'librarian', 0), 'Resumed · librarian will pick it up')
  assert.equal(resumeStatusText('resume-only', 'ops', 1), 'Resumed · back to todo, waits on 1 card')
  assert.equal(predictedStatus(0), 'ready')
  assert.equal(predictedStatus(2), 'todo')
})

test('decisionStatusText and reviewStatusText: held decisions and reviews name the resulting status', () => {
  assert.equal(decisionStatusText('Merge editions', 'librarian', 0), 'Merge editions · librarian will resume')
  assert.equal(decisionStatusText('Approve', 'ops', 1), 'Approve · back to todo, waits on 1 card')
  assert.equal(decisionStatusText('Approve', 'ops', 3), 'Approve · back to todo, waits on 3 cards')
  assert.equal(reviewStatusText('Accept', 'accept', 'default'), 'Accept · card will be marked done')
  assert.equal(reviewStatusText('Request changes', 'changes', 'default'), 'Request changes · back to default')
})

test('resumeCorrectionText: only when the returned status differs from the prediction', () => {
  assert.equal(resumeCorrectionText(0, 'ready', 'librarian'), null)
  assert.equal(resumeCorrectionText(1, 'todo', 'librarian'), null)
  assert.equal(resumeCorrectionText(0, undefined, 'librarian'), null)
  assert.equal(resumeCorrectionText(0, 'todo', 'librarian'), 'Sent · back to todo, waits on another card')
  assert.equal(resumeCorrectionText(1, 'ready', 'librarian'), 'Resumed · librarian will pick it up')
  assert.equal(resumeCorrectionText(0, 'running', 'librarian'), 'Sent · the card is now running')
})

const blocked = { status: 'blocked' }
const either = parseAskBlock('ASK: Merge?\nOPTIONS: keep-both=Keep both | merge=Merge editions\nRECOMMEND: keep-both')
const noRec = parseAskBlock('ASK: Merge?\nOPTIONS: keep-both=Keep both | merge=Merge editions')
const fallback = parseAskBlock('Upload failed with invalid_format.')

test('rowMainAction: decision button, Reply, Accept/Request changes, Allow/Deny, Open thread', () => {
  const d = rowMainAction({ kind: 'decision', ask: either, card: blocked })
  assert.equal(d.kind, 'decide')
  assert.equal(d.kind === 'decide' ? d.button.label : '', 'Keep both')
  assert.deepEqual(rowMainAction({ kind: 'decision', ask: fallback, card: blocked }), { kind: 'reply', label: 'Reply' })
  assert.deepEqual(rowMainAction({ kind: 'decision', ask: noRec, card: blocked }), { kind: 'reply', label: 'Reply' })
  const yes = rowMainAction({ kind: 'decision', ask: parseAskBlock('ASK: Ship it?\nRECOMMEND: yes'), card: blocked })
  assert.equal(yes.kind === 'decide' ? yes.button.label : '', 'Approve')
  const acc = rowMainAction({ kind: 'review', recommendation: 'accept', card: { status: 'review' } })
  assert.equal(acc.kind === 'review' ? acc.button.label : '', 'Accept')
  const chg = rowMainAction({ kind: 'review', recommendation: 'changes', card: { status: 'review' } })
  assert.equal(chg.kind === 'review' ? chg.button.label : '', 'Request changes')
  assert.deepEqual(rowMainAction({ kind: 'approval' }), { kind: 'approval', allow: 'Allow', deny: 'Deny' })
  assert.deepEqual(rowMainAction({ kind: 'failed' }), { kind: 'open-thread', label: 'Open thread →' })
  assert.deepEqual(rowMainAction({ kind: 'clarify' }), { kind: 'open-thread', label: 'Open thread →' })
})

test('rowMenu: Resume without reply on blocked cards only', () => {
  assert.deepEqual(rowMenu({ kind: 'decision', ask: fallback, card: blocked }), [
    { id: 'resume-only', label: 'Resume without reply' }
  ])
  assert.deepEqual(rowMenu({ kind: 'review', recommendation: 'accept', card: { status: 'review' } }), [])
  assert.deepEqual(rowMenu({ kind: 'approval' }), [])
  assert.deepEqual(rowMenu({ kind: 'failed' }), [])
  assert.deepEqual(rowMenu({ kind: 'clarify' }), [])
})

test('sendButtons: always shown, disabled while empty; filled only on a fallback card', () => {
  const empty = sendButtons('  ', false)
  assert.equal(empty.resume.disabled, true)
  assert.equal(empty.note.disabled, true)
  assert.equal(empty.helper, 'Type a reply to enable')
  const typed = sendButtons('go with A', false)
  assert.equal(typed.resume.disabled, false)
  assert.equal(typed.helper, null)
  assert.equal(typed.resume.variant, 'default')
  assert.equal(typed.note.variant, 'outline')
  const withButtons = sendButtons('go with A', true)
  assert.equal(withButtons.resume.variant, 'outline')
  assert.equal(withButtons.note.variant, 'outline')
  assert.equal(sendButtons('x', true).resume.label, 'Send & resume')
  assert.equal(sendButtons('x', true).note.label, 'Send note')
})

test('rowMeta: "<bot> · waiting <d> · <ask> · Rec: <label>." with the lowercase profile name', () => {
  const m = rowMeta({
    botName: 'librarian',
    wait: 'waiting 1d',
    line: "Run the trace on the next ingest, or wait for Saturday's batch?",
    rec: 'Next ingest'
  })
  assert.equal(
    [m.bot, m.wait, m.rest].join(' · '),
    "librarian · waiting 1d · Run the trace on the next ingest, or wait for Saturday's batch? · Rec: Next ingest."
  )
  assert.equal(rowMeta({ botName: 'dev', wait: 'waiting 4h', line: null, rec: null }).rest, null)
  // The page model names bots as written (lowercase) in Needs-you, In flight and Reports rows.
  const m2 = fixturePage()
  for (const i of m2.needsYou) if (i.bot !== null) assert.equal(i.botName, i.bot)
  for (const b of m2.bots) assert.equal(b.name, b.bot)
  for (const r of m2.reports) assert.equal(r.botName, r.bot)
})

test('collapsed NEEDS YOU rows carry no description line (only failed keeps its status line)', () => {
  const m = fixturePage()
  assert.ok(m.needsYou.length > 0)
  for (const i of m.needsYou) {
    if (i.item.kind === 'failed') continue
    assert.equal(i.line, null, i.key)
  }
})

test('expanded decision text shows the description exactly once', () => {
  const free = parseAskBlock('Preview done, awaiting approval per group. Three groups left.')
  assert.deepEqual(decisionText(free), {
    question: null,
    detail: 'Preview done, awaiting approval per group. Three groups left.'
  })
  assert.deepEqual(decisionText(parseAskBlock('Run brew.')), { question: null, detail: 'Run brew.' })
  assert.deepEqual(decisionText(parseAskBlock(null)), { question: null, detail: null })
  const yn = parseAskBlock('ASK: Run the trace on the next ingest?\nRECOMMEND: yes\n\nThe last ingest dropped 3 rows.')
  assert.deepEqual(decisionText(yn), {
    question: 'Run the trace on the next ingest?',
    detail: 'The last ingest dropped 3 rows.'
  })
  assert.deepEqual(decisionText(parseAskBlock('ASK: What should the cutoff be?')), {
    question: 'What should the cutoff be?',
    detail: null
  })
})

test('bot rows: phoneParts labels the scheduled figure; parts (desktop) stay as before', () => {
  const lib = fixturePage().bots.find(b => b.bot === 'librarian')
  assert.ok(lib)
  const text = (ps: typeof lib.parts) => ps.map(p => (p.kind === 'card' ? p.card.id : p.text)).join(' · ')
  assert.match(text(lib.parts), /^1 scheduled( · |$)/)
  assert.match(text(lib.phoneParts), /^1 scheduled card( · |$)/)
  // Every other bot (running, ready, idle) reads the same on phone and desktop.
  for (const b of fixturePage().bots.filter(r => r.bot !== 'librarian')) assert.deepEqual(b.phoneParts, b.parts)
})

test('bot-row search matches the status line shown: phoneParts on a narrow viewport, parts on desktop', () => {
  const has = (m: PageModel) => m.bots.some(b => b.bot === 'librarian')
  // The phone label "1 scheduled card" is only on the phone status line.
  assert.equal(has(fixturePage({ query: '1 scheduled card', narrow: true })), true)
  assert.equal(has(fixturePage({ query: '1 scheduled card', narrow: false })), false)
  assert.equal(has(fixturePage({ query: '1 scheduled card' })), false)
  // The shared prefix matches either way, and desktop search (narrow absent or false) is unchanged.
  assert.equal(has(fixturePage({ query: '1 scheduled', narrow: true })), true)
  assert.equal(has(fixturePage({ query: '1 scheduled' })), true)
  assert.deepEqual(
    fixturePage({ query: 'scheduled', narrow: false }).bots.map(b => b.bot),
    fixturePage({ query: 'scheduled' }).bots.map(b => b.bot)
  )
})

test('bot-row search leaves out job names on the phone when the job state is unreadable; desktop unchanged', () => {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value as Summary
  const page = (state: 'ok' | 'unreadable', narrow: boolean | undefined) =>
    buildPage({
      now: NOW,
      tz: 'America/Chicago',
      summary: {
        ok: true,
        summary: { ...summary, cron: [{ ...cronProfile('ops', [job({ name: 'zz hidden scout' })]), state }] },
        at: NOW
      },
      state: { ok: true, response: guardStateResponse(readJson('tests/fixtures/state.sample.json')).value },
      gateway: { at: NOW, profiles: [] },
      lastVisitAt: null,
      filter: { bot: null, query: 'zz hidden scout' },
      narrow
    })
  const has = (m: PageModel) => m.bots.some(b => b.bot === 'ops')
  // On the phone the unreadable profile shows only the gap, so its hidden job name does not match.
  assert.equal(has(page('unreadable', true)), false)
  assert.notEqual(page('unreadable', false).bots.find(b => b.bot === 'ops')?.jobsGap ?? null, null)
  // Readable job state on the phone, and desktop either way, still match the job name.
  assert.equal(has(page('ok', true)), true)
  assert.equal(has(page('unreadable', false)), true)
  assert.equal(has(page('unreadable', undefined)), true)
})

test('phone bot-row search matches the visible quiet-failure note when the job state is unreadable', () => {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value as Summary
  const jobs = [
    // First failure on a 4 h interval: a quiet note on the ops row.
    job({ id: 'j_quiet', name: 'zz quiet scout', last_status: 'error', failure_streak: 1 }),
    job({ id: 'j_plain', name: 'zz plain scout' })
  ]
  const page = (query: string) =>
    buildPage({
      now: NOW,
      tz: 'America/Chicago',
      summary: {
        ok: true,
        summary: { ...summary, cron: [{ ...cronProfile('ops', jobs), state: 'unreadable' }] },
        at: NOW
      },
      state: { ok: true, response: guardStateResponse(readJson('tests/fixtures/state.sample.json')).value },
      gateway: { at: NOW, profiles: [] },
      lastVisitAt: null,
      filter: { bot: null, query },
      narrow: true
    })
  const ops = (m: PageModel) => m.bots.find(b => b.bot === 'ops')
  const row = ops(page('zz quiet scout'))
  assert.ok(row)
  assert.notEqual(row.jobsGap, null)
  assert.ok(row.notes.some(n => n.includes('zz quiet scout')))
  // A job name with no note stays hidden behind the gap, so it does not match.
  assert.equal(ops(page('zz plain scout')), undefined)
})

// ── Phone job cards (improve-mobile-layout task 2.4): status pill text and tone, LAST and NEXT ──

const at = (mo: number, d: number, h: number, mi = 0) => Date.UTC(2026, mo - 1, d, h, mi) / 1000

function jobsPage(jobs: ReturnType<typeof job>[]): PageModel {
  const summary = guardSummary(readJson('tests/fixtures/summary.sample.json')).value as Summary
  return buildPage({
    now: NOW,
    tz: 'America/Chicago',
    summary: { ok: true, summary: { ...summary, cron: [cronProfile('ops', jobs)] }, at: NOW },
    state: { ok: true, response: guardStateResponse(readJson('tests/fixtures/state.sample.json')).value },
    gateway: { at: NOW, profiles: [] },
    lastVisitAt: null,
    filter: { bot: null, query: '' }
  })
}

test('phone job cards: status, tone, LAST and NEXT for every job state; the desktop line is unchanged', () => {
  const jobs = [
    job({ id: 'j_ok', name: 'ok job', last_run_at: at(12, 3, 13, 1), next_run_at: at(12, 4, 13) }),
    job({ id: 'j_never', name: 'new job', last_run_at: null, last_status: null, next_run_at: at(12, 23, 11, 57) }),
    job({ id: 'j_paused', name: 'paused job', paused: true, last_run_at: at(12, 1, 9), next_run_at: at(12, 4, 9) }),
    job({ id: 'j_off', name: 'disabled job', enabled: false, last_run_at: at(12, 1, 9), next_run_at: null }),
    job({ id: 'j_fail', name: 'failing job', last_status: 'error', failure_streak: 1, last_run_at: at(12, 3, 17) }),
    job({
      id: 'j_dlv',
      name: 'delivery job',
      last_status: 'delivery_failed',
      last_run_at: at(12, 3, 16),
      next_run_at: null
    }),
    job({
      id: 'j_pfail',
      name: 'paused failing job',
      paused: true,
      last_status: 'error',
      failure_streak: 2,
      last_run_at: at(12, 1, 9),
      next_run_at: null
    })
  ]
  const ops = jobsPage(jobs).bots.find(b => b.bot === 'ops')
  assert.ok(ops)
  const row = (id: string) => {
    const j = ops.jobs.find(x => x.key === `ops:${id}`)
    assert.ok(j, id)
    return { status: j.status, last: j.last, next: j.next, line: j.line }
  }
  assert.deepEqual(row('j_ok'), {
    status: { text: 'ok', tone: 'ok' },
    last: 'Today 7:01 AM',
    next: 'Fri 7:00 AM',
    line: 'ok job · ok · last checked 7:01 AM · next Fri 7:00 AM'
  })
  assert.deepEqual(row('j_never'), {
    status: { text: 'not run yet', tone: 'neutral' },
    last: 'Never',
    next: 'Dec 23 5:57 AM',
    line: 'new job · not run yet · next Dec 23 5:57 AM'
  })
  assert.deepEqual(row('j_paused'), {
    status: { text: 'paused', tone: 'neutral' },
    last: 'Tue 3:00 AM',
    next: 'Paused',
    line: 'paused job · paused · last checked Tue 3:00 AM'
  })
  assert.deepEqual(row('j_off'), {
    status: { text: 'paused', tone: 'neutral' },
    last: 'Tue 3:00 AM',
    next: 'Paused',
    line: 'disabled job · paused · last checked Tue 3:00 AM'
  })
  assert.deepEqual(row('j_fail'), {
    status: { text: 'failed', tone: 'bad' },
    last: 'Today 11:00 AM',
    next: 'Today 3:00 PM',
    line: 'failing job · failed · last checked 11:00 AM · next 3:00 PM'
  })
  assert.deepEqual(row('j_dlv'), {
    status: { text: 'delivery failed', tone: 'bad' },
    last: 'Today 10:00 AM',
    next: '—',
    line: 'delivery job · delivery failed · last checked 10:00 AM'
  })
  // Paused with a failed last run: the phone pill reads paused (neutral); the desktop line and the failure
  // indicator are unchanged.
  assert.deepEqual(row('j_pfail'), {
    status: { text: 'paused', tone: 'neutral' },
    last: 'Tue 3:00 AM',
    next: 'Paused',
    line: 'paused failing job · failed · last checked Tue 3:00 AM'
  })
  assert.equal(ops.jobs.find(x => x.key === 'ops:j_pfail')?.failing, true)
})

test('recommends panel: long labels and recommendations are clamped in the view model, the full label is kept', () => {
  const longLabel = 'Keep every follow-up log for ninety days, compressed'
  const ask = parseAskBlock(
    `ASK: Which retention policy?\nOPTIONS: long=${longLabel} | short=Keep 30 days\nRECOMMEND: long`
  )
  const [first, second] = decisionButtons(ask)
  assert.ok(first !== undefined && second !== undefined)
  assert.equal(first.label.length <= REC_DISPLAY.buttonLabel, true)
  assert.equal(first.label, 'Keep every follow-up log for ninety…')
  assert.equal(first.fullLabel, longLabel)
  // What is written back is untouched: the DECISION comment carries the full label.
  assert.equal(first.optionLabel, longLabel)
  assert.equal(second.label, 'Keep 30 days')

  const rec = recommendationDisplay('x'.repeat(300))
  assert.equal(rec?.length, REC_DISPLAY.recommendation)
  assert.equal(recommendationDisplay('  Merge it now.  '), 'Merge it now.')
  assert.equal(recommendationDisplay('   '), null)
  assert.equal(recommendationDisplay(null), null)
})

test('recommends panel: styles let long text wrap inside the panel (min-width 0, wrapping buttons)', () => {
  const css = readFileSync('src/ui/styles.ts', 'utf8')
  const panel = /recPanel:[\s\S]*?\n {2}\}\),/.exec(css)?.[0] ?? ''
  assert.match(panel, /minWidth: 0/)
  assert.match(panel, /overflowWrap: 'anywhere'/)
  const btn = /optionBtn: \{[\s\S]*?\n {2}\}/.exec(css)?.[0] ?? ''
  assert.match(btn, /whiteSpace: 'normal'/)
  assert.match(btn, /overflowWrap: 'anywhere'/)
  assert.doesNotMatch(btn, /ellipsis|nowrap/)
  const ui = readFileSync('src/ui/needs-you.tsx', 'utf8')
  assert.equal((ui.match(/style=\{s\.optionBtn\}/g) ?? []).length, 2)
})
