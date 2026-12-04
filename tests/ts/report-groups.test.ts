// Reports grouped by type (reports-modal): the pure rules. Grouping, order, the one-line summary, the rail cap, the
// archive hand-off, the deep link parse/resolve. Acceptance criteria: AC1-AC6, AC13, AC25, AC26 (docs/design/reports-modal).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GatewaySnapshot } from '../../src/core/page-model.ts'
import { buildPage } from '../../src/core/page-model.ts'
import {
  buildReportGroups,
  nextAfterArchive,
  RAIL_CAP,
  railVisibleCount,
  resolveViewer,
  summarizeReport
} from '../../src/core/report-groups.ts'
import { parseReportHash, reportPath } from '../../src/core/report-route.ts'
import { formatLongDate, formatRunDate } from '../../src/core/time.ts'
import { enT } from '../../src/core/translate.ts'
import { NOW, report } from './helpers.ts'

const TZ = 'America/New_York'

function pageWith(
  reports: ReturnType<typeof report>[],
  opts: { archived?: string[]; query?: string; bot?: string } = {}
) {
  const gateway: GatewaySnapshot = {
    at: NOW,
    profiles: [{ profile: 'default', ok: true, error: null, lastGoodAt: NOW, reports, waiting: [] }]
  }
  return buildPage({
    now: NOW,
    tz: TZ,
    summary: null,
    state: {
      ok: true,
      response: {
        ok: true,
        label: null,
        state: { version: 1, snoozes: [], archived: opts.archived ?? [], last_visit_at: null }
      }
    },
    gateway,
    lastVisitAt: null,
    filter: { bot: opts.bot ?? null, query: opts.query ?? '' }
  })
}

const run = (id: string, job: string, name: string, agoH: number, over: Partial<ReturnType<typeof report>> = {}) =>
  report({ session_id: id, job_id: job, job_name: name, delivered_at: NOW - agoH * 3600, unread: false, ...over })

// ── AC1-AC3, AC5: one row per job_id, counts, unread, order ──

test('AC1: one group per job_id; the same job never appears as separate groups', () => {
  const m = pageWith([
    run('b1', 'jobB', 'Briefing', 24),
    run('b2', 'jobB', 'Briefing', 48),
    run('w1', 'jobW', 'Weekly', 5),
    run('b0', 'jobB', 'Briefing', 1)
  ])
  assert.equal(m.reportGroups.length, 2)
  assert.deepEqual(m.reportGroups.map(g => g.jobId).sort(), ['jobB', 'jobW'])
  assert.equal(m.reportGroups.find(g => g.jobId === 'jobB')?.runs.length, 3)
})

test('AC1: two jobs with the same name stay separate; an empty name falls back to the existing label', () => {
  const m = pageWith([run('a', 'job1', 'Scout', 1), run('b', 'job2', 'Scout', 2), run('c', 'job3', '', 3)])
  assert.equal(m.reportGroups.length, 3)
  assert.equal(m.reportGroups.find(g => g.jobId === 'job3')?.title, 'Report')
})

test('AC1: a run with no job_id is its own group (never merged with another)', () => {
  const m = pageWith([run('a', '', 'Odd', 1), run('b', '', 'Odd', 2)])
  assert.equal(m.reportGroups.length, 2)
})

test('AC2: a group carries the title, bot, latest delivered time, run count and a summary', () => {
  const m = pageWith([
    run('b1', 'jobB', 'Briefing', 24, { preview: 'Older text that is long enough to be a summary line, yes.' }),
    run('b0', 'jobB', 'Briefing', 1, {
      preview: '# Briefing\nGateway is running and the Notes mount is present, all fine.'
    })
  ])
  const g = m.reportGroups[0]
  assert.ok(g !== undefined)
  assert.equal(g.title, 'Briefing')
  assert.equal(g.botName, 'default')
  assert.equal(g.latest.item.session_id, 'b0') // the newest run, whatever the input order
  assert.equal(g.delivered, m.reports.find(r => r.item.session_id === 'b0')?.delivered)
  assert.equal(g.summary, 'Gateway is running and the Notes mount is present, all fine.')
  assert.equal(g.runs.length, 2)
})

test('AC2: "1 run" is singular', () => {
  const m = pageWith([run('a', 'j', 'Weekly', 1)])
  assert.equal(enT('reports.runCount', 1), '1 run')
  assert.equal(enT('reports.runCount', 13), '13 runs')
  assert.equal(m.reportGroups[0]?.runs.length, 1)
})

test('AC3: a group is unread iff any run is; the unread count is the number of unread runs', () => {
  const m = pageWith([
    run('a', 'j1', 'One', 1, { unread: true }),
    run('b', 'j1', 'One', 2, { unread: true }),
    run('c', 'j1', 'One', 3),
    run('d', 'j2', 'Two', 1)
  ])
  const one = m.reportGroups.find(g => g.jobId === 'j1')
  const two = m.reportGroups.find(g => g.jobId === 'j2')
  assert.equal(one?.anyUnread, true)
  assert.equal(one?.unreadCount, 2)
  assert.equal(two?.anyUnread, false)
})

test('AC5 (Q2): types with an unread run first, then by latest run time, newest first', () => {
  const m = pageWith([
    run('a', 'jA', 'A read new', 1),
    run('b', 'jB', 'B unread old', 30, { unread: true }),
    run('c', 'jC', 'C read old', 10),
    run('d', 'jD', 'D unread new', 5, { unread: true }),
    // an old unread run makes the whole type unread, even though its latest run is read
    run('e1', 'jE', 'E', 2),
    run('e2', 'jE', 'E', 90, { unread: true })
  ])
  assert.deepEqual(
    m.reportGroups.map(g => g.title),
    ['E', 'D unread new', 'B unread old', 'A read new', 'C read old']
  )
})

test('runs inside a group are newest first, with a stable tie-break', () => {
  const g = buildReportGroups(
    pageWith([run('x2', 'j', 'T', 5), run('x1', 'j', 'T', 5), run('x3', 'j', 'T', 1)]).reports,
    false
  )[0]
  assert.deepEqual(
    g?.runs.map(r => r.item.session_id),
    ['x3', 'x1', 'x2']
  )
})

// ── AC13: run labels ──

test('AC13: the rail label is weekday + date + time; the header time is the long form', () => {
  const t = Date.UTC(2026, 11, 4, 12, 1) / 1000 // Fri Dec 4 2026, 7:01 AM New York
  assert.equal(formatRunDate(t, TZ), 'Fri Dec 4, 7:01 AM')
  assert.equal(formatLongDate(t, TZ), 'Fri, Dec 4 · 7:01 AM')
  // Two runs on the same day never look alike.
  assert.notEqual(formatRunDate(t, TZ), formatRunDate(t + 3600, TZ))
})

// ── 5.4 summary rule (Q4) ──

test('summary: the real 2026-12-04 briefing preview becomes its first prose sentence, no markdown syntax', () => {
  const preview =
    '# Executive Briefing - 2026-12-04\n**Decision required.**\n\n## Executive Summary\nGateway is running and the Notes mount is present. Honcho is the one soft spot: its TCP port answers but `honcho-api` shows "unhealthy" in Docker (up 38h), and my HTTP check failed locally. Progress is mostly infra and specs (push alerting, centralized logging, ask-block contrac'
  const s = summarizeReport(preview)
  assert.match(s, /^Gateway is running and the Notes mount is present\. Honcho is the one soft spot/)
  assert.doesNotMatch(s, /[#*`]/)
})

test('summary: skips headings, table rows and rules; strips bold, code, links, list markers and quotes', () => {
  assert.equal(
    summarizeReport(
      '# Title\n\n| a | b |\n|---|---|\n---\n- **Bold lead** with `code` and a [link](https://x.test/y) that runs long enough'
    ),
    'Bold lead with code and a link that runs long enough'
  )
  assert.equal(
    summarizeReport('> quoted line that is certainly long enough to be picked as the summary'),
    'quoted line that is certainly long enough to be picked as the summary'
  )
})

test('summary: no line reaches 40 characters -> the last text line; headings only -> the last heading; empty -> empty', () => {
  assert.equal(summarizeReport('# T\nshort one\n**short two**'), 'short two')
  assert.equal(summarizeReport('# Only a heading'), 'Only a heading')
  assert.equal(summarizeReport(''), '')
  assert.equal(summarizeReport('\n\n  \n'), '')
})

test('summary: never leaves raw markdown syntax (#, **) in the result', () => {
  for (const p of [
    '## H\n**x** y',
    '* * *\n**Decision required.**',
    '1. **First** item with `inline` code that goes on for a while',
    '___\n__bold__ words'
  ]) {
    assert.doesNotMatch(summarizeReport(p), /[#*]|^\d\. /, p)
  }
})

test('a running latest run says "Run in progress" instead of a summary', () => {
  const m = pageWith([
    run('a', 'j', 'Scout', 1, { running: true, preview: 'partial text that is long enough to otherwise be a summary' })
  ])
  assert.equal(m.reportGroups[0]?.summary, 'Run in progress')
})

// ── Archive, search and bot filter on groups ──

test('archived runs leave their group; a type with only archived runs is not in the list (Q5)', () => {
  const m = pageWith([run('a', 'j1', 'One', 1), run('b', 'j1', 'One', 2), run('c', 'j2', 'Two', 3)], {
    archived: ['report:default:a', 'report:default:c']
  })
  assert.deepEqual(
    m.reportGroups.map(g => [g.jobId, g.runs.map(r => r.item.session_id)]),
    [['j1', ['b']]]
  )
  assert.deepEqual(m.archivedGroups.map(g => g.jobId).sort(), ['j1', 'j2'])
})

test('search matches a type when any run matches; the rail still lists every run of the type', () => {
  const m = pageWith(
    [
      run('a', 'j1', 'One', 1, { preview: 'alpha' }),
      run('b', 'j1', 'One', 2, { preview: 'needle' }),
      run('c', 'j2', 'Two', 3)
    ],
    {
      query: 'needle'
    }
  )
  assert.equal(m.reportGroups.length, 1)
  assert.equal(m.reportGroups[0]?.runs.length, 2)
})

test("the bot filter keeps only that bot's types", () => {
  const m = pageWith([run('a', 'j1', 'One', 1), run('b', 'j2', 'Two', 2)], { bot: 'ops' })
  assert.equal(m.reportGroups.length, 0)
})

// ── Q9 rail cap, Q5 archive hand-off ──

test('Q9: the rail shows the most recent 30 runs, "Show older" reveals the rest, a deep run beyond 30 shows all', () => {
  assert.equal(RAIL_CAP, 30)
  assert.equal(railVisibleCount(13, 0, false), 13)
  assert.equal(railVisibleCount(30, 0, false), 30)
  assert.equal(railVisibleCount(100, 0, false), 30)
  assert.equal(railVisibleCount(100, 29, false), 30)
  assert.equal(railVisibleCount(100, 30, false), 100) // the current run would be hidden: show everything
  assert.equal(railVisibleCount(100, 0, true), 100)
})

test('AC25: after Archive the viewer goes to the next older run, else the next newer, else it closes', () => {
  const g = buildReportGroups(
    pageWith([run('a', 'j', 'T', 1), run('b', 'j', 'T', 2), run('c', 'j', 'T', 3)]).reports,
    false
  )[0]
  assert.ok(g !== undefined)
  assert.equal(nextAfterArchive(g.runs, 0)?.item.session_id, 'b')
  assert.equal(nextAfterArchive(g.runs, 1)?.item.session_id, 'c')
  assert.equal(nextAfterArchive(g.runs, 2)?.item.session_id, 'b') // the oldest: step to the newer neighbor
  assert.equal(nextAfterArchive(g.runs.slice(0, 1), 0), null)
})

// ── AC26: the deep link ──

test('AC26: parseReportHash reads report and run; reportPath writes them (encoded), omitting run for the latest', () => {
  assert.deepEqual(parseReportHash('#/mission-control?report=abc&run=20261204_070100_x'), {
    report: 'abc',
    run: '20261204_070100_x'
  })
  assert.deepEqual(parseReportHash('#/mission-control?report=abc'), { report: 'abc', run: null })
  assert.deepEqual(parseReportHash('#/mission-control?report=abc&run='), { report: 'abc', run: null })
  assert.equal(parseReportHash('#/mission-control'), null)
  assert.equal(parseReportHash(''), null)
  assert.equal(parseReportHash('#/kanban?report=abc'), null) // only on this page
  assert.equal(parseReportHash('#/mission-control?report='), null)
  // The path form is not a deep link: the host matches a plugin route on its pathname, so it never reaches the page.
  assert.equal(parseReportHash('#/mission-control/reports/abc/run1'), null)
  assert.equal(reportPath('abc', null), '/mission-control?report=abc')
  assert.equal(reportPath('abc', 'r 1&x'), '/mission-control?report=abc&run=r+1%26x')
  assert.deepEqual(parseReportHash(`#${reportPath('abc', 'r 1&x')}`), { report: 'abc', run: 'r 1&x' })
})

test('AC26 / 5.5: resolveViewer falls back to the latest run for an unknown run, and to the list for an unknown report', () => {
  const m = pageWith([run('a', 'j1', 'One', 1), run('b', 'j1', 'One', 2), run('c', 'j2', 'Two', 3)], {
    archived: ['report:default:c']
  })
  const at = (job: string, id: string | null) => resolveViewer(m.reportGroups, m.archivedGroups, job, id)
  assert.equal(at('j1', null)?.run.item.session_id, 'a')
  assert.equal(at('j1', 'b')?.run.item.session_id, 'b')
  assert.equal(at('j1', 'nope')?.run.item.session_id, 'a')
  assert.equal(at('nope', null), null)
  assert.equal(at('nope', 'a'), null)
  // An archived run opens in the archived group, a type with only archived runs still resolves for its run.
  assert.equal(at('j2', 'c')?.group.archived, true)
  assert.equal(at('j2', 'c')?.run.item.session_id, 'c')
})
