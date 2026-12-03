// Sanitized, realistic fixture data for the render harness (titles from docs/design). Shapes follow docs/contract.md
// (backend) and docs/research/gateway-contracts.md (gateway). Times are relative to `now` (epoch seconds) so the page
// always shows "today". Scenarios: busy (default), healthy, degraded.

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

/** One scenario: everything the stub needs. */
export function scenario(name, now) {
  const lastVisit = todayAt(now, 7, 2) < now - 600 ? todayAt(now, 7, 2) : now - 3 * H
  const healthy = name === 'healthy'
  const degraded = name === 'degraded'
  const cards = healthy ? [] : busyCards(now)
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
