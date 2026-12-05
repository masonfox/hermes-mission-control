// Sanitized, realistic fixture data for the render harness (titles from docs/design). Shapes follow docs/contract.md
// (backend) and docs/research/gateway-contracts.md (gateway). Times are relative to `now` (epoch seconds) so the page
// always shows "today". Scenarios: busy (default), healthy, degraded, frame1 and frame3 (the round-2 design sample
// data, docs/design/mission-control-design-round2.md and PDF frames 1/3/5), and live-fallback (card t_4853ea09 as it is
// on the live board, a blocked card with a null reason, plus a second card carrying its block-event-3061 ask, read from
// tests/ts/fixtures/ask-block/t_4853ea09.reason.txt and passed in as `extras.liveAskReason`), and mobile (the
// improve-mobile-layout phone checks at ?w=mobile: a blocked decision with ⋯ and a hyphenated title, a stale review
// with a long hyphenated title, an approval, a failed job, a snoozed card, and an ops bot with five jobs in every
// job state, including one that never ran and one that is paused).

import { withMarkdownReports } from './markdown-fixture.js'
import { withReportGroups } from './reports-fixture.js'

const H = 3600
const D = 86400
const ZERO = {
  running: 0,
  ready: 0,
  todo: 0,
  triage: 0,
  scheduled: 0,
  review: 0,
  blocked_person: 0,
  waiting_cards_time: 0,
  done: 0
}

/** Epoch seconds of today's local `h:m`. */
function todayAt(now, h, m) {
  const d = new Date(now * 1000)
  d.setHours(h, m, 0, 0)
  return Math.floor(d.getTime() / 1000)
}

function bot(counts, active = []) {
  return { ...ZERO, ...counts, active }
}

function job(over) {
  return {
    enabled: true,
    paused: false,
    schedule: { kind: 'interval', minutes: 60, expr: null, run_at: null, display: 'every 60m' },
    interval_seconds: H,
    last_status: 'ok',
    last_error: null,
    last_delivery_error: null,
    failure_streak: 0,
    delivers_to_inbox: true,
    created_at: null,
    ...over
  }
}

function card(over) {
  return {
    status: 'blocked',
    block_kind: 'needs_input',
    event_id: 100,
    review_summary_full: null,
    session_id: null,
    open_parents: 0,
    ...over
  }
}

function busyCards(now) {
  return [
    card({
      id: 't_3b3fb006',
      title: 'Preview native-scan duplicates: Fear and Trembling and The Essential Kierkegaard',
      assignee: 'librarian',
      event_id: 4812,
      since: now - 2 * D - 3 * H,
      session_id: '20261201_081500_lib1',
      reason:
        'ASK: Merge or keep both editions?\nOPTIONS: keep-both=Keep both, link as related | merge=Merge editions\nRECOMMEND: keep-both\nWHY: The Essential Kierkegaard is an anthology that contains Fear and Trembling, so they are different works.\n\nNative scan matched both records on the shared ISBN prefix 978-0-14. The anthology adds four essays.'
    }),
    card({
      id: 't_2c7f9a41',
      title: 'Bump the ingest worker to Python 3.13',
      assignee: 'dev',
      event_id: 4901,
      since: now - 7 * H,
      session_id: '20261203_050000_dev1',
      reason:
        'ASK: Upgrade the ingest worker to Python 3.13 now?\nRECOMMEND: yes\nWHY: All 214 tests pass on 3.13 and the old runtime leaves support next month.'
    }),
    card({
      id: 't_5c1d2e30',
      title: 'Grant NAS snapshot access for the Honcho backups',
      assignee: 'ops',
      block_kind: 'capability',
      event_id: 4850,
      since: now - 1 * D - 2 * H,
      reason:
        'Need Mason to grant snapshot rights on the NAS dataset tank/honcho. I cannot run zfs allow without sudo on the NAS. Once granted I will finish the migration.'
    }),
    card({
      id: 't_7a9e0b11',
      title: 'Review merge preview groups for the series audit',
      assignee: 'librarian',
      block_kind: null,
      event_id: 4870,
      since: now - 20 * H,
      session_id: '20261202_160000_lib2',
      open_parents: 1,
      reason: 'Preview done, nothing merged. Awaiting approval per group; 12 groups listed in the card comments.'
    }),
    card({
      id: 't_c5270358',
      title: '[librarian/series-audit] missing_index (7 member(s))',
      assignee: 'librarian',
      event_id: 4410,
      since: now - 5 * D - 4 * H,
      reason:
        'ASK: Which series index should the seven members use when the publisher numbering conflicts?\nRECOMMEND: publisher\n\nSeven members of the Penguin Great Ideas series have no index in the catalog.'
    }),
    card({
      id: 't_9a0b1c2d',
      title: 'Retire the legacy cron runner',
      assignee: 'dev',
      event_id: 4930,
      since: now - 3 * H,
      reason: 'ASK: Remove the legacy runner this week?\nRECOMMEND: yes'
    }),
    card({
      id: 't_5d2a9f17',
      title: 'Book ingest watcher: switch to event trigger',
      assignee: 'dev',
      status: 'review',
      block_kind: null,
      event_id: 5120,
      since: now - 4 * H,
      session_id: '20261203_080000_dev2',
      reason:
        'RECOMMEND: accept\nSwitched the watcher from a 5-minute poll to filesystem events. 38 tests pass; CPU idle drops from 3% to 0.2%.',
      review_summary_full:
        'RECOMMEND: accept\nSwitched the watcher from a 5-minute poll to filesystem events.\n\n38 tests pass; CPU idle drops from 3% to 0.2%. A fallback poll runs every hour in case events are dropped.'
    })
  ]
}

function bots(now) {
  return {
    default: bot({ scheduled: 2, todo: 1, done: 24 }),
    ops: bot({ running: 1, todo: 2, done: 43, blocked_person: 1, waiting_cards_time: 3 }, [
      {
        id: 't_8e41c2a0',
        title: 'Migrate Honcho DB backup to NAS snapshot',
        status: 'running',
        latest: 'Copied 3 of 5 tables; waiting on the snapshot permission card.',
        since: now - 2 * H
      }
    ]),
    dev: bot({ ready: 1, review: 1, todo: 1, done: 15, blocked_person: 2, waiting_cards_time: 2 }, [
      {
        id: 't_6e0d1b22',
        title: 'Tag release candidates for the ingest service',
        status: 'ready',
        latest: null,
        since: now - 5 * H
      }
    ]),
    librarian: bot({ done: 19, blocked_person: 3, waiting_cards_time: 1 })
  }
}

function busyCron(now, opsUnreadable = false) {
  return [
    {
      profile: 'default',
      state: 'ok',
      error: null,
      jobs: [
        job({
          id: 'a1b2c3d4e5f6',
          name: 'Daily Executive Briefing',
          schedule: { kind: 'cron', minutes: null, expr: '0 7 * * *', run_at: null, display: '0 7 * * *' },
          interval_seconds: D,
          last_run_at: todayAt(now, 7, 0),
          next_run_at: todayAt(now, 7, 0) + D
        }),
        job({
          id: 'b2c3d4e5f6a1',
          name: 'Blocked column groomer',
          last_run_at: now - 25 * 60,
          next_run_at: now + 35 * 60
        }),
        job({
          id: 'c3d4e5f6a1b2',
          name: 'Weekly chief-of-staff review',
          schedule: { kind: 'cron', minutes: null, expr: '0 18 * * 0', run_at: null, display: '0 18 * * 0' },
          interval_seconds: 7 * D,
          last_run_at: now - 4 * D,
          next_run_at: now + 3 * D
        })
      ]
    },
    opsUnreadable
      ? { profile: 'ops', state: 'unreadable', error: 'jobs.json: invalid JSON at line 1', jobs: [] }
      : {
          profile: 'ops',
          state: 'ok',
          error: null,
          jobs: [
            job({
              id: 'd4e5f6a1b2c3',
              name: 'infra scout',
              schedule: { kind: 'interval', minutes: 240, expr: null, run_at: null, display: 'every 240m' },
              interval_seconds: 4 * H,
              last_run_at: now - 50 * 60,
              next_run_at: now - 50 * 60 + 4 * H,
              last_status: 'error',
              last_error: 'ssh: connect to host nas port 22: Connection timed out',
              failure_streak: 1
            })
          ]
        },
    { profile: 'dev', state: 'no_jobs', error: null, jobs: [] },
    {
      profile: 'librarian',
      state: 'ok',
      error: null,
      jobs: [
        job({
          id: 'e5f6a1b2c3d4',
          name: 'BookOrbit Book Dock Triage',
          schedule: { kind: 'cron', minutes: null, expr: '0 9 * * *', run_at: null, display: '0 9 * * *' },
          interval_seconds: D,
          last_run_at: now - 3 * H,
          next_run_at: now - 3 * H + D,
          last_status: 'error',
          last_error: 'BookOrbit API returned 503 Service Unavailable',
          failure_streak: 1
        })
      ]
    }
  ]
}

function healthyCron(now) {
  return busyCron(now).map(p => ({
    ...p,
    jobs: p.jobs.map(j => ({ ...j, last_status: 'ok', last_error: null, failure_streak: 0 }))
  }))
}

function inbox(now) {
  const item = (session_id, job_id, job_name, delivered_at, unread, preview, running = false) => ({
    session_id,
    job_id,
    job_name,
    delivered_at,
    unread,
    running,
    preview
  })
  return {
    default: [
      item(
        '20261203_070000_brief',
        'a1b2c3d4e5f6',
        'Daily Executive Briefing',
        todayAt(now, 7, 0) + 95,
        true,
        'Good morning. Three things today: the Kierkegaard duplicate needs your call, the Honcho backup migration is two-thirds done, and the BookOrbit triage failed at 9:00 with a 503.'
      ),
      item(
        '20261203_groomer_1',
        'b2c3d4e5f6a1',
        'Blocked column groomer',
        now - 25 * 60 + 40,
        true,
        'Moved 2 cards to todo after their parents finished: t_41aa09c2, t_41aa09c3. Six cards still wait on other cards or time.'
      ),
      item(
        '20261129_weekly',
        'c3d4e5f6a1b2',
        'Weekly chief-of-staff review',
        now - 4 * D + 120,
        false,
        'Week in review: 17 cards done (ops 8, librarian 5, dev 3, default 1). Two decisions waited more than two days.'
      ),
      item(
        '20261202_groomer_9',
        'b2c3d4e5f6a1',
        'Blocked column groomer',
        now - 1 * D,
        false,
        'Nothing moved; all blocked cards still wait on parents.'
      )
    ],
    ops: [
      item(
        '20261203_scout_a',
        'd4e5f6a1b2c3',
        'infra scout',
        now - 5 * H,
        false,
        'All 6 hosts healthy. NAS pool at 71%. Proxmox backups completed 02:10.'
      )
    ],
    dev: [],
    librarian: [
      item(
        '20261202_triage',
        'e5f6a1b2c3d4',
        'BookOrbit Book Dock Triage',
        now - 1 * D - 3 * H,
        false,
        'Triaged 14 new files: 11 imported, 2 duplicates held for review, 1 unreadable EPUB.'
      )
    ]
  }
}

const TRANSCRIPT = {
  '20261203_070000_brief':
    'Good morning. Three things today:\n\n1. Librarian needs your call on the Kierkegaard duplicates (Fear and Trembling vs. The Essential Kierkegaard). Recommendation: keep both, link as related.\n2. Ops has the Honcho backup migration two-thirds done; it waits on NAS snapshot rights.\n3. The BookOrbit Book Dock Triage failed at 9:00 with a 503. It runs again tomorrow at 9:00.\n\nCalendar: no meetings before noon. Weather: clear, 4°C.'
}

// ── Round-2 design frames (frame1 busy, frame3 healthy; frame 5 is frame1 at phone width) ──
// Titles, ids, bots, waits, questions, recommendations, report times and previews are the design's, verbatim.

/** Epoch seconds of the most recent Sunday 18:00 before `now`. */
function lastSunday18(now) {
  const d = new Date(now * 1000)
  d.setDate(d.getDate() - (d.getDay() === 0 ? 7 : d.getDay()))
  d.setHours(18, 0, 0, 0)
  return Math.floor(d.getTime() / 1000)
}

function frameCards(now) {
  return [
    card({
      id: 't_c5270358',
      title: '[librarian/series-audit] missing_index (7 member(s))',
      assignee: 'librarian',
      event_id: 4410,
      since: now - 5 * D - 2 * H,
      reason: 'ASK: Asks how to number the 7 unindexed members\nRECOMMEND: original publication order'
    }),
    card({
      id: 't_3b3fb006',
      title: 'Preview native-scan duplicates: Fear and Trembling and The Essential Kierkegaard',
      assignee: 'librarian',
      event_id: 4812,
      since: now - 2 * D, // exactly 48 h: 'waiting 2d', not yet stale (stale is over 48 h)
      session_id: '20261201_081500_lib1',
      reason:
        'ASK: Merge or keep both editions?\nOPTIONS: keep-both=Keep both, link as related | merge=Merge editions\nRECOMMEND: keep-both\nWHY: The native scan matched both books. The Essential Kierkegaard is an anthology that includes Fear and Trembling, so they share text but are different editions.'
    }),
    card({
      id: 't_01c3db15',
      title: 'Check for a natural upcoming ingest and capture before/after staging trace',
      assignee: 'librarian',
      event_id: 4890,
      since: now - 1 * D - 1 * H,
      open_parents: 1,
      reason:
        "ASK: Run the trace on the next ingest, or wait for Saturday's batch?\nOPTIONS: next=Next ingest | saturday=Wait for Saturday's batch\nRECOMMEND: next"
    }),
    card({
      id: 't_5d2a9f17',
      title: 'Book ingest watcher: switch to event trigger',
      assignee: 'dev',
      status: 'review',
      block_kind: null,
      event_id: 5120,
      since: now - 4 * H,
      session_id: '20261203_080000_dev2',
      reason: 'RECOMMEND: accept\nReady for review',
      review_summary_full: 'RECOMMEND: accept\nReady for review'
    })
  ]
}

function frameCron(now, healthy) {
  const scoutRun = healthy ? todayAt(now, 15, 0) : todayAt(now, 11, 0)
  const groomerRun = healthy ? todayAt(now, 15, 0) : todayAt(now, 11, 0)
  return [
    {
      profile: 'default',
      state: 'ok',
      error: null,
      jobs: [
        job({
          id: 'a1b2c3d4e5f6',
          name: 'Daily Executive Briefing',
          schedule: { kind: 'cron', minutes: null, expr: '0 7 * * *', run_at: null, display: '0 7 * * *' },
          interval_seconds: D,
          last_run_at: todayAt(now, 7, 0),
          next_run_at: todayAt(now, 7, 0) + D
        }),
        job({
          id: 'b2c3d4e5f6a1',
          name: 'Blocked column groomer',
          last_run_at: groomerRun,
          next_run_at: groomerRun + H
        }),
        job({
          id: 'c3d4e5f6a1b2',
          name: 'Weekly chief-of-staff review',
          schedule: { kind: 'cron', minutes: null, expr: '0 18 * * 0', run_at: null, display: '0 18 * * 0' },
          interval_seconds: 7 * D,
          last_run_at: lastSunday18(now),
          next_run_at: lastSunday18(now) + 7 * D
        })
      ]
    },
    {
      profile: 'ops',
      state: 'ok',
      error: null,
      jobs: [
        job({
          id: 'd4e5f6a1b2c3',
          name: 'infra scout',
          schedule: { kind: 'interval', minutes: 240, expr: null, run_at: null, display: 'every 240m' },
          interval_seconds: 4 * H,
          last_run_at: scoutRun,
          next_run_at: scoutRun + 4 * H,
          ...(healthy
            ? {}
            : {
                last_status: 'error',
                last_error: 'ssh: connect to host nas port 22: Connection timed out',
                failure_streak: 1
              })
        })
      ]
    },
    { profile: 'dev', state: 'no_jobs', error: null, jobs: [] },
    {
      profile: 'librarian',
      state: 'ok',
      error: null,
      jobs: [
        job({
          id: 'e5f6a1b2c3d4',
          name: 'BookOrbit Book Dock Triage',
          schedule: { kind: 'cron', minutes: null, expr: '0 9 * * *', run_at: null, display: '0 9 * * *' },
          interval_seconds: D,
          last_run_at: todayAt(now, 9, 0),
          next_run_at: todayAt(now, 9, 0) + D
        })
      ]
    }
  ]
}

function frameInbox(now, healthy) {
  const item = (session_id, job_id, job_name, delivered_at, unread, preview) => ({
    session_id,
    job_id,
    job_name,
    delivered_at,
    unread,
    running: false,
    preview
  })
  const at = (h, m) => todayAt(now, h, m)
  const runHour = healthy ? 15 : 11
  return {
    default: [
      item(
        '20261203_070000_brief',
        'a1b2c3d4e5f6',
        'Daily Executive Briefing',
        at(7, 0),
        !healthy,
        healthy
          ? 'Nothing needed you overnight. Honcho DB backup migration finished.'
          : '4 items need you, 3 from librarian. Honcho DB backup migration is underway.'
      ),
      item('20261203_groomer_f', 'b2c3d4e5f6a1', 'Blocked column groomer', at(runHour, 0), false, ''),
      item('20261129_weekly', 'c3d4e5f6a1b2', 'Weekly chief-of-staff review', lastSunday18(now), false, '')
    ],
    ops: [
      item(
        '20261203_scout_f',
        'd4e5f6a1b2c3',
        'infra scout',
        at(runHour, 0),
        healthy,
        healthy ? 'All hosts reachable; no changes since the last run.' : ''
      )
    ],
    dev: [],
    librarian: [
      item(
        '20261203_triage_f',
        'e5f6a1b2c3d4',
        'BookOrbit Book Dock Triage',
        at(9, 0),
        !healthy,
        healthy
          ? 'New files triaged and staged for import.'
          : 'New Book Dock files triaged; one possible duplicate pair sent to you.'
      )
    ]
  }
}

function frameScenario(name, now) {
  const healthy = name === 'frame3'
  const ops = bot({ running: 1, todo: 2, done: 43, waiting_cards_time: 3 }, [
    {
      id: 't_8e41c2a0',
      title: 'Migrate Honcho DB backup to NAS snapshot',
      status: 'running',
      latest: null,
      since: now - 2 * H
    }
  ])
  const summary = {
    version: 1,
    generated_at: now,
    kanban: {
      ok: true,
      error: null,
      open_mode: 'ro',
      cards: healthy ? [] : frameCards(now),
      bots: {
        default: bot({ scheduled: 2, todo: 1, done: 24 }),
        ops,
        dev: bot(healthy ? { ready: 1, todo: 1, done: 15 } : { ready: 1, review: 1, todo: 1, done: 15 }),
        librarian: bot(healthy ? { done: 19 } : { done: 19, blocked_person: 3 })
      },
      totals: {
        ...ZERO,
        running: 1,
        ready: 1,
        todo: 4,
        scheduled: 2,
        review: healthy ? 0 : 1,
        blocked_person: healthy ? 0 : 3,
        waiting_cards_time: healthy ? 6 : 3,
        done: 101
      },
      recent_done: [
        { id: 't_41aa0001', title: 'Rotate Proxmox API token', assignee: 'ops', completed_at: todayAt(now, 8, 10) },
        {
          id: 't_41aa0002',
          title: 'Fix cover art for Either/Or',
          assignee: 'librarian',
          completed_at: todayAt(now, 9, 40)
        },
        {
          id: 't_41aa0003',
          title: 'Pin esbuild in the ingest service',
          assignee: 'dev',
          completed_at: todayAt(now, 10, 20)
        }
      ]
    },
    cron: frameCron(now, healthy),
    profiles: ['default', 'dev', 'librarian', 'ops']
  }
  return {
    summary,
    state: {
      ok: true,
      label: null,
      state: { version: 1, snoozes: [], archived: [], last_visit_at: todayAt(now, 7, 2) }
    },
    inbox: frameInbox(now, healthy),
    sessions: { default: [], ops: [], dev: [], librarian: [] },
    approvals: {},
    transcripts: {},
    downProfiles: []
  }
}

// ── live-fallback: t_4853ea09 today (null reason) and its event-3061 ask on a second card ──
function liveCards(now, liveAskReason) {
  return [
    card({
      id: 't_4853ea09',
      title: 'File the converted EPUB for request 143 (A Christmas Memory)',
      assignee: 'librarian',
      event_id: 3124,
      since: now - 6 * H,
      session_id: '20261202_141000_lib7',
      reason: null
    }),
    card({
      id: 't_4853e306',
      title: 'File the converted EPUB for request 143 (event 3061 ask)',
      assignee: 'librarian',
      event_id: 3061,
      since: now - 1 * D - 3 * H,
      session_id: '20261202_141000_lib7',
      reason: liveAskReason ?? null
    })
  ]
}

// ── mobile: the phone layout checks (improve-mobile-layout design D8), clock CLOCK.morning (Thu 11:30 AM) ──

function mobileCards(now) {
  return [
    card({
      id: 't_9f2c1a77',
      title: "Arm the dead-man's switch for the nightly re-index of the ingest queue",
      assignee: 'ops',
      event_id: 6101,
      since: now - 4 * H,
      session_id: '20261203_073000_ops4',
      reason:
        'ASK: Arm the switch before tonight’s re-index?\nOPTIONS: arm=Arm it | wait=Wait a night\nRECOMMEND: arm\nWHY: The last two re-index runs hung without paging anyone.'
    }),
    card({
      id: 't_4e7b2d90',
      title: 'Re-check the hand-picked cross-reference set after the state-of-the-art-catalog-migration',
      assignee: 'librarian',
      status: 'review',
      block_kind: null,
      event_id: 6050,
      since: now - 3 * D - 2 * H,
      session_id: '20261130_093000_lib3',
      reason: 'RECOMMEND: accept\nAll 212 cross-references resolve after the migration.',
      review_summary_full: 'RECOMMEND: accept\nAll 212 cross-references resolve after the migration.'
    }),
    card({
      id: 't_1d5e8c43',
      title: 'Pick a retention window for the follow-up logs',
      assignee: 'dev',
      event_id: 6120,
      since: now - 6 * H,
      reason: 'ASK: Keep follow-up logs for 30 or 90 days?\nRECOMMEND: 30 days'
    })
  ]
}

function mobileCron(now) {
  return [
    {
      profile: 'default',
      state: 'ok',
      error: null,
      jobs: [
        job({
          id: 'a1b2c3d4e5f6',
          name: 'Daily Executive Briefing',
          schedule: { kind: 'cron', minutes: null, expr: '0 7 * * *', run_at: null, display: '0 7 * * *' },
          interval_seconds: D,
          last_run_at: todayAt(now, 7, 0),
          next_run_at: todayAt(now, 7, 0) + D
        })
      ]
    },
    {
      profile: 'ops',
      state: 'ok',
      error: null,
      jobs: [
        // ok today: LAST "Today 7:01 AM", NEXT "Fri 7:00 AM"
        job({
          id: 'f1a2b3c4d5e6',
          name: 'Nightly re-index check',
          schedule: { kind: 'cron', minutes: null, expr: '1 7 * * *', run_at: null, display: '1 7 * * *' },
          interval_seconds: D,
          last_run_at: todayAt(now, 7, 1),
          next_run_at: todayAt(now, 7, 0) + D
        }),
        // ok on another weekday: LAST "Mon 6:00 PM", NEXT "Mon 6:00 PM"
        job({
          id: 'f2a3b4c5d6e7',
          name: 'Weekly backup verify',
          schedule: { kind: 'cron', minutes: null, expr: '0 18 * * 1', run_at: null, display: '0 18 * * 1' },
          interval_seconds: 7 * D,
          last_run_at: todayAt(now, 18, 0) - 3 * D,
          next_run_at: todayAt(now, 18, 0) + 4 * D
        }),
        // last run more than 7 days ago: LAST "Nov 21 9:15 AM"
        job({
          id: 'f3a4b5c6d7e8',
          name: 'Certificate expiry audit',
          schedule: { kind: 'interval', minutes: 20160, expr: null, run_at: null, display: 'every 20160m' },
          interval_seconds: 14 * D,
          last_run_at: todayAt(now, 9, 15) - 12 * D,
          next_run_at: todayAt(now, 9, 15) + 2 * D
        }),
        // never run: LAST "Never", NEXT "Dec 23 5:57 AM"
        job({
          id: 'f4a5b6c7d8e9',
          name: 'Disk SMART report',
          schedule: { kind: 'cron', minutes: null, expr: '57 5 23 * *', run_at: null, display: '57 5 23 * *' },
          interval_seconds: 30 * D,
          last_run_at: null,
          next_run_at: todayAt(now, 5, 57) + 20 * D,
          last_status: null
        }),
        // paused: NEXT "Paused"
        job({
          id: 'f5a6b7c8d9e0',
          name: 'Log rotation',
          paused: true,
          schedule: { kind: 'cron', minutes: null, expr: '0 3 * * *', run_at: null, display: '0 3 * * *' },
          interval_seconds: D,
          last_run_at: todayAt(now, 3, 0) - 2 * D,
          next_run_at: null
        })
      ]
    },
    { profile: 'dev', state: 'no_jobs', error: null, jobs: [] },
    {
      profile: 'librarian',
      state: 'ok',
      error: null,
      jobs: [
        // failing daily job on another bot: a Failed item in Needs you and a red pill in In flight
        job({
          id: 'e5f6a1b2c3d4',
          name: 'BookOrbit Book Dock Triage',
          schedule: { kind: 'cron', minutes: null, expr: '0 9 * * *', run_at: null, display: '0 9 * * *' },
          interval_seconds: D,
          last_run_at: todayAt(now, 9, 0),
          next_run_at: todayAt(now, 9, 0) + D,
          last_status: 'error',
          last_error: 'BookOrbit API returned 503 Service Unavailable',
          failure_streak: 1
        })
      ]
    }
  ]
}

function mobileScenario(now) {
  const summary = {
    version: 1,
    generated_at: now,
    kanban: {
      ok: true,
      error: null,
      open_mode: 'ro',
      cards: mobileCards(now),
      bots: {
        default: bot({ scheduled: 3, done: 50 }),
        ops: bot({ scheduled: 2, done: 60, blocked_person: 1, waiting_cards_time: 2 }),
        dev: bot({ done: 10, blocked_person: 1, waiting_cards_time: 2 }),
        librarian: bot({ done: 20, review: 1 })
      },
      // "2 waiting on you · 4 waiting on cards/time · 5 scheduled · 140 done · 1 snoozed"
      totals: { ...ZERO, scheduled: 5, review: 1, blocked_person: 2, waiting_cards_time: 4, done: 140 },
      recent_done: [
        { id: 't_41aa0001', title: 'Rotate Proxmox API token', assignee: 'ops', completed_at: todayAt(now, 8, 10) }
      ]
    },
    cron: mobileCron(now),
    profiles: ['default', 'dev', 'librarian', 'ops']
  }
  const sessions = {
    default: [
      {
        id: '20261203_093000_def9',
        title: 'Rotate backup keys',
        source: 'desktop',
        status: 'waiting',
        last_active: now - 40 * 60,
        started_at: now - 55 * 60
      }
    ],
    ops: [],
    dev: [],
    librarian: []
  }
  return {
    summary,
    state: {
      ok: true,
      label: null,
      state: {
        version: 1,
        snoozes: [{ key: 'card:t_1d5e8c43', until: now + 20 * H }],
        archived: [],
        last_visit_at: todayAt(now, 7, 2)
      }
    },
    inbox: { default: [], ops: [], dev: [], librarian: [] },
    sessions,
    approvals: {
      '20261203_093000_def9': [
        {
          request_id: 'req_8a1c',
          command: 'rsync -a --delete /srv/keys/ nas:/backup/keys/',
          description: 'Copy the rotated backup keys to the NAS',
          choices: ['once', 'session', 'deny'],
          allow_permanent: false
        }
      ]
    },
    transcripts: {},
    downProfiles: []
  }
}

/** sheets: the phone-sheets and In-flight clarity checks (phone-sheets change). The mobile scenario with one more
 * decision (an age under 24 h beside ages over it), a running ops card with a start time and a latest line, a bot with
 * a single job whose next run is ahead (relative text), a failing librarian job, and one healthy idle bot with no
 * jobs (the quiet line). The bot rows then differ in urgency, so the order shows. */
function sheetsScenario(now) {
  const data = mobileScenario(now)
  const k = data.summary.kanban
  // Nothing waits on ops or default, so the bot rows differ in urgency: dev and librarian (waiting on you), ops
  // (running), default (scheduled), then the quiet idle line.
  data.sessions.default = []
  k.cards = [
    ...k.cards.map(c => (c.assignee === 'ops' ? { ...c, assignee: 'dev' } : c)),
    card({
      id: 't_b2c3d4e5',
      title: 'Which NAS volume for Honcho backups?',
      assignee: 'dev',
      event_id: 6130,
      since: now - 9 * H,
      session_id: '20261203_020000_ops9',
      reason:
        'ASK: Which volume should hold the Honcho backups?\nOPTIONS: v1=volume1 | v3=volume3\nRECOMMEND: v1\nWHY: volume3 already hosts the Honcho stack, so a volume3 failure would take the backups with it.'
    })
  ]
  k.bots = {
    default: bot({ scheduled: 1, done: 50 }),
    ops: bot({ running: 1, scheduled: 2, done: 60, blocked_person: 2, waiting_cards_time: 2 }, [
      {
        id: 't_8e41c2a0',
        title: 'Migrate Honcho DB backup to NAS snapshot',
        status: 'running',
        latest: 'Copied 3 of 5 snapshots',
        since: now - 18 * 60
      }
    ]),
    dev: bot({ done: 10, blocked_person: 2, waiting_cards_time: 2 }),
    librarian: bot({ done: 20, review: 1 }),
    'gruvbox-shots': bot({ done: 4 })
  }
  k.totals = { ...ZERO, running: 1, scheduled: 3, review: 1, blocked_person: 2, waiting_cards_time: 4, done: 144 }
  data.summary.cron = [
    ...data.summary.cron.map(c =>
      c.profile === 'default' ? { ...c, jobs: c.jobs.map(j => ({ ...j, next_run_at: now + 66 * 60 })) } : c
    ),
    { profile: 'gruvbox-shots', state: 'no_jobs', error: null, jobs: [] }
  ]
  data.summary.profiles = [...data.summary.profiles, 'gruvbox-shots']
  data.sessions['gruvbox-shots'] = []
  data.inbox['gruvbox-shots'] = []
  return data
}

/** pills: the Needs-you type pill colors (phone-sheets change). The sheets scenario plus a default session waiting on a
 * pending approval and an ops session waiting with no approval (a clarify item), so all five kinds are on screen:
 * Decision, Approval, Clarify, Review, Failed. */
function pillsScenario(now) {
  const data = sheetsScenario(now)
  const waiting = (id, title, mins) => ({
    id,
    title,
    source: 'desktop',
    status: 'waiting',
    last_active: now - mins * 60,
    started_at: now - (mins + 15) * 60
  })
  data.sessions.default = [waiting('20261203_093000_def9', 'Rotate backup keys', 40)]
  data.sessions.ops = [waiting('20261203_100000_ops4', 'Plan the NAS volume move', 25)]
  data.approvals = {
    '20261203_093000_def9': [
      {
        request_id: 'req_8a1c',
        command: 'rsync -a --delete /srv/keys/ nas:/backup/keys/',
        description: 'Copy the rotated backup keys to the NAS',
        choices: ['once', 'session', 'deny'],
        allow_permanent: false
      }
    ],
    '20261203_100000_ops4': []
  }
  return data
}

/** actions: the phone-sheet action redesign (phone-sheets change, "Phone sheet actions are pinned, full-width and
 * touch-sized"). The pills scenario (Decision, Approval, Clarify, Review, Failed) plus a blocked Decision with four long
 * options and a recommendation, and a blocked Decision with no recommendation and a very long body (WHY, detail with
 * paths and an error code). */
function actionsScenario(now) {
  const data = pillsScenario(now)
  const PARA =
    'The nightly Honcho backup writes a full pg_dump of the honcho-db container, then copies it to /volume3/backups/honcho/2026-12-03.dump and prunes anything older than fourteen days. Last night the copy stopped at 61 percent with exit code ENOSPC because the share ran out of room, and the prune step never ran. '
  data.summary.kanban.cards = [
    ...data.summary.kanban.cards,
    card({
      id: 't_c1d2e3f4',
      title: 'Pick the Honcho backup strategy',
      assignee: 'ops',
      event_id: 8001,
      since: now - 3 * H,
      session_id: '20261203_074500_ops5',
      reason:
        'ASK: How should the Honcho backups run from now on?\nOPTIONS: (A) Keep the nightly full dump on volume3 and add a weekly prune that keeps only the four newest dumps. (B) Switch to incremental WAL archiving to volume1, with a monthly full base backup and a restore drill every quarter. (C) Snapshot the whole honcho-db volume with Synology Snapshot Replication every six hours. (D) Stop backing up Honcho and rely on the Dockge stack definition alone\nRECOMMEND: B\nWHY: WAL archiving gives point-in-time recovery and keeps each night small, so the share stops filling up.'
    }),
    card({
      id: 't_d4e5f6a7',
      title: 'Decide how to land the long-running ingest migration without losing the in-flight imports',
      assignee: 'dev',
      event_id: 8002,
      since: now - 7 * H,
      session_id: '20261203_064500_dev7',
      reason: `ASK: Which landing order do you want for the ingest migration?\nWHY: ${PARA.repeat(3)}\n\n${PARA.repeat(4)}Error E_NOSPC at /volume3/backups/honcho/2026-12-03.dump and a second failure at /volume1/staging/ingest/queue.lock.`
    })
  ]
  data.summary.kanban.totals = { ...data.summary.kanban.totals, blocked_person: 6 }
  return data
}

/** long-rec: the overflow regression (t_fb7fb908). Two blocked decisions whose recommendation and option text are far
 * past the ask-block guidance (rec <= ~120 chars, labels <= ~40): a lettered ask (the PR #6 shape) and a key=label ask
 * with 60-char labels, an unbroken 90-character token and a 240-char rationale. Both start in the mobile layout. */
function longRecScenario(now) {
  const data = mobileScenario(now)
  const LONG = 'Merge it now and rely on the release workflow to cut the tag, then verify the published release notes'
  const TOKEN = 'a'.repeat(90)
  data.summary.kanban.cards = [
    card({
      id: 't_7f0a0001',
      title: 'Mission Control PR #6: render markdown in report bodies and decide how to land it',
      assignee: 'dev',
      event_id: 7001,
      since: now - 3 * H,
      session_id: '20261203_073000_dev1',
      reason: `ASK: How should PR #6 land?\nOPTIONS: (A) ${LONG}. Squash keeps history tidy. (B) Rebase first, wait for the CI re-run to finish green, then merge with a merge commit so the release notes show every commit. (C) Hold until the design review of the reports modal is signed off by Mason.\nRECOMMEND: A. ${LONG}, because every check is green and the version bump is already on main so nothing else blocks it from going out today.\nWHY: ${LONG}.\n\nDetail goes here.`
    }),
    card({
      id: 't_7f0a0002',
      title: 'Pick the retention policy for follow-up logs',
      assignee: 'ops',
      event_id: 7002,
      since: now - 5 * H,
      session_id: '20261203_073000_ops7',
      reason: `ASK: Which retention policy?\nOPTIONS: keep-short=Keep follow-up logs for thirty days then delete them | keep-long=Keep every follow-up log for ninety days, compressed | token=${TOKEN}\nRECOMMEND: keep-short\nWHY: ${LONG}.\n\nDetail.`
    })
  ]
  data.summary.kanban.totals = { ...data.summary.kanban.totals, blocked_person: 2, review: 0 }
  return data
}

/** One scenario: everything the stub needs. `extras.liveAskReason`: the block-event-3061 text for live-fallback. */
export function scenario(name, now, extras = {}) {
  if (name === 'long-rec') return longRecScenario(now)
  if (name === 'markdown') return withMarkdownReports(frameScenario('frame3', now), now)
  if (name.startsWith('reports')) {
    return withReportGroups(frameScenario('frame3', now), now, {
      many: name === 'reports-many',
      running: name === 'reports-running',
      empty: name === 'reports-empty',
      allUnread: name === 'reports-unread'
    })
  }
  if (name === 'frame1' || name === 'frame3') return frameScenario(name, now)
  if (name === 'mobile') return mobileScenario(now)
  if (name === 'sheets') return sheetsScenario(now)
  if (name === 'pills') return pillsScenario(now)
  if (name === 'actions') return actionsScenario(now)
  const lastVisit = todayAt(now, 7, 2) < now - 600 ? todayAt(now, 7, 2) : now - 3 * H
  const healthy = name === 'healthy'
  const degraded = name === 'degraded'
  const live = name === 'live-fallback'
  const cards = healthy ? [] : live ? liveCards(now, extras.liveAskReason) : busyCards(now)
  const recent = [
    { id: 't_41aa0001', title: 'Rotate Proxmox API token', assignee: 'ops', completed_at: now - 2 * H },
    { id: 't_41aa0002', title: 'Fix cover art for Either/Or', assignee: 'librarian', completed_at: now - 3 * H },
    { id: 't_41aa0003', title: 'Pin esbuild in the ingest service', assignee: 'dev', completed_at: now - 26 * H }
  ]
  const summary = {
    version: 1,
    generated_at: now,
    kanban: {
      ok: true,
      error: null,
      open_mode: 'ro',
      cards,
      bots: healthy
        ? {
            ...bots(now),
            dev: bot({ ready: 1, done: 16 }, bots(now).dev.active),
            ops: bot({ running: 1, done: 43, waiting_cards_time: 3 }, bots(now).ops.active),
            librarian: bot({ done: 22 })
          }
        : bots(now),
      totals: healthy
        ? { ...ZERO, running: 1, ready: 1, todo: 4, scheduled: 2, waiting_cards_time: 6, done: 104 }
        : {
            ...ZERO,
            running: 1,
            ready: 1,
            todo: 4,
            scheduled: 2,
            review: 1,
            blocked_person: 6,
            waiting_cards_time: 6,
            done: 101
          },
      recent_done: recent
    },
    cron: healthy ? healthyCron(now) : busyCron(now, degraded),
    profiles: ['default', 'dev', 'librarian', 'ops']
  }

  const state = degraded
    ? {
        ok: false,
        label: 'saved state unreadable',
        state: { version: 1, snoozes: [], archived: [], last_visit_at: null }
      }
    : {
        ok: true,
        label: null,
        state: {
          version: 1,
          snoozes: healthy ? [] : [{ key: 'card:t_9a0b1c2d', until: now + 20 * H }],
          archived: ['report:default:20261202_groomer_9'],
          last_visit_at: lastVisit
        }
      }

  const sessions = { default: [], ops: [], dev: [], librarian: [] }
  const approvals = {}
  if (!healthy) {
    sessions.ops.push({
      id: '20261203_093000_ops9',
      title: 'Rotate backup keys',
      source: 'desktop',
      status: 'waiting',
      last_active: now - 40 * 60,
      started_at: now - 55 * 60
    })
    approvals['20261203_093000_ops9'] = [
      {
        request_id: 'req_7f3a',
        command: 'rsync -a --delete /srv/honcho/ nas:/backup/honcho/ --password-file=********',
        description: 'Copy the Honcho backup to the NAS (credentials redacted)',
        choices: ['once', 'session', 'deny'],
        allow_permanent: false
      }
    ]
    sessions.default.push({
      id: '20261203_101500_def4',
      title: "Plan next week's reading list",
      source: 'desktop',
      status: 'waiting',
      last_active: now - 15 * 60,
      started_at: now - 30 * 60
    })
  }
  sessions.default.push({
    id: '20261203_110000_def5',
    title: 'Draft the quarterly notes',
    source: 'desktop',
    status: 'working',
    last_active: now - 60,
    started_at: now - 600
  })

  return {
    summary,
    state,
    inbox: inbox(now),
    sessions,
    approvals,
    transcripts: TRANSCRIPT,
    downProfiles: degraded ? ['librarian'] : []
  }
}
