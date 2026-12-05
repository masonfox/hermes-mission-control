// English message bundle: every user-visible string of the page. Registered with `ctx.i18n.register({ en })`
// (register.ts) and read through `usePluginI18n(PLUGIN_ID)` in components, or `createTranslator(en)` in the pure
// core. Functions take interpolation arguments; pluralization lives here. Wording follows the specs and
// docs/design/mission-control-design-round2.md. A failed run is never described as being run again by
// anyone: the scheduler simply runs the job at its next time.

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "once", "twice", "3 times". */
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

/** "a", "a and b", "a, b and c". */
const list = (items: readonly string[]) => {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

export const en = {
  nav: {
    label: 'Mission Control',
    withCount: (n: number) => `Mission Control · ${n}`,
    badge: (n: number) => `${plural(n, 'item needs', 'items need')} you`
  },
  page: {
    title: 'Mission Control',
    searchPlaceholder: 'Search cards and reports',
    allBots: 'All bots',
    clearFilter: 'Clear filter',
    filterBy: (bot: string) => `Only ${bot}`,
    loading: 'Loading…',
    searchLabel: 'Search Mission Control',
    eyebrow: 'Mission Control',
    boardLink: 'Board ↗',
    jobsLink: 'Scheduled jobs ↗'
  },
  sections: {
    needsYou: 'Needs you',
    inFlight: 'In flight',
    reports: 'Reports'
  },
  headline: {
    count: (n: number) => (n === 1 ? '1 thing needs you.' : `${n} things need you.`),
    waitingOn: (bot: string, n: number) => (n === 1 ? `${bot} is waiting on it.` : `${bot} is waiting on ${n}.`),
    moving: 'Everything else is moving.',
    nothing: 'Nothing needs you.',
    finishedSince: (n: number, time: string) => `${plural(n, 'card', 'cards')} finished since ${time}.`,
    brokenOne: (job: string, n: number) => `Nothing needs you, but ${job} has failed ${times(n)}.`,
    brokenMany: (n: number) => `Nothing needs you, but ${n} jobs have failed.`,
    offline: (sources: string, n: number) =>
      n === 0
        ? `Can't reach ${sources}, so this may not be everything.`
        : `Can't reach ${sources}; ${n === 1 ? '1 thing needs' : `${n} things need`} you.`
  },
  sources: {
    board: 'the board',
    jobState: (profile: string) => `${profile} job state`,
    gateway: (profile: string) => profile,
    savedState: 'saved state'
  },
  since: {
    at: (time: string) => `Since you were here at ${time}`,
    newDecisions: (n: number) => plural(n, 'new decision', 'new decisions'),
    newReports: (n: number) => plural(n, 'new report', 'new reports'),
    cardsDone: (n: number) => plural(n, 'card done', 'cards done')
  },
  tags: {
    decision: 'Decision',
    approval: 'Approval',
    clarify: 'Clarify',
    review: 'Review',
    failed: 'Failed'
  },
  actions: {
    approve: 'Approve',
    decline: 'Decline',
    approveWithNote: 'Approve with note',
    send: 'Send',
    sendResume: 'Send & resume',
    sendNote: 'Send note',
    resumeWithoutReply: 'Resume without reply',
    retryResume: 'Retry resume',
    moreActions: 'More actions',
    reply: 'Reply',
    more: 'More',
    less: 'Less',
    snooze: 'Snooze',
    laterToday: 'Later today',
    tomorrow: 'Tomorrow',
    nextWeek: 'Next week',
    openThread: 'Open thread →',
    allow: 'Allow',
    deny: 'Deny',
    accept: 'Accept',
    requestChanges: 'Request changes',
    markUnread: 'Mark unread',
    markAllRead: (n: number) => `Mark all read (${n})`,
    markAllReadAll: 'Mark all read',
    archive: 'Archive',
    showArchived: 'Show archived',
    hideArchived: 'Hide archived',
    unarchive: 'Unarchive',
    refresh: 'Refresh',
    showSnoozed: 'Show snoozed',
    hideSnoozed: 'Hide snoozed',
    unsnooze: 'Unsnooze'
  },
  needsYou: {
    snoozedEmpty: 'No snoozed items',
    snoozedResurface: (time: string) => `Back in Needs you ${time}`,
    empty: 'Nothing needs you',
    oldest: (age: string) => `oldest ${age}`,
    emptyDetail: 'Every bot is working or waiting on something other than you.',
    replyHelper: 'Type a reply to enable',
    statusSentReady: (bot: string) => `Sent · ${bot} will resume`,
    statusSentTodo: (n: number) => `Sent · back to todo, waits on ${plural(n, 'card', 'cards')}`,
    statusNote: 'Sent · stays blocked',
    statusDecisionReady: (label: string, bot: string) => `${label} · ${bot} will resume`,
    statusDecisionTodo: (label: string, n: number) => `${label} · back to todo, waits on ${plural(n, 'card', 'cards')}`,
    statusReviewAccept: (label: string) => `${label} · card will be marked done`,
    statusReviewChanges: (label: string, bot: string) => `${label} · back to ${bot}`,
    statusResumedReady: (bot: string) => `Resumed · ${bot} will pick it up`,
    statusResumedTodo: (n: number) => `Resumed · back to todo, waits on ${plural(n, 'card', 'cards')}`,
    actualTodo: 'Sent · back to todo, waits on another card',
    actualReady: (bot: string) => `Resumed · ${bot} will pick it up`,
    actualOther: (status: string) => `Sent · the card is now ${status}`,
    resumeFailed: 'Sent as a note · resume failed',
    copied: 'Copied',
    copyManually: 'Press Ctrl+C to copy',
    copyChip: (text: string) => `Copy ${text}`,
    optionsHeading: 'Options',
    rec: (label: string) => `Rec: ${label}`,
    replyLabel: 'Reply',
    replyPlaceholder: (bot: string) => `Reply to ${bot}…`,
    recommends: (bot: string) => `${bot} recommends`,
    recommendationUnclear: 'recommendation unclear',
    why: 'Why',
    showReason: 'Show full reason',
    noReason: 'No reason given',
    unassigned: 'Unassigned',
    clarifyWaiting: (bot: string, title: string | null) =>
      title === null || title === ''
        ? `${bot} is waiting for your answer`
        : `${bot} is waiting for your answer in “${title}”`,
    approvalAsks: (bot: string) => `${bot} wants to run`,
    failedLine: (job: string, n: number, time: string) => `${job} has failed ${times(n)} · last ${time}`,
    snoozedUntil: (time: string) => `Snoozed until ${time}`,
    staleChanged: 'This card changed since you opened it. The page has been refreshed.',
    sendFailed: 'Could not send. Nothing was changed.',
    backendStale:
      'Could not send: the Mission Control backend is older than this page. Restart the Hermes gateway, then try again. Nothing was changed.',
    cliFailed:
      'Could not send: the Hermes kanban command failed. Nothing was changed. The details are in the Hermes logs (errors.log).',
    partialFailed: 'Comment saved, but the card did not move. Choose again to finish.',
    respondFailed: 'Could not answer here. Open the thread to answer it there.',
    openThreadUnavailable: 'Open this thread from the sidebar; this version of Hermes cannot open it from here.',
    noThread: 'This card has no thread to open.',
    snoozeFailed: 'Could not save the snooze. Nothing was changed.',
    replyAdded: 'Reply added.',
    sendingDecision: (label: string) => `${label} · sending…`,
    approvalCommand: 'Command',
    reviewSummary: 'Summary',
    question: 'Question',
    lastError: 'Last error'
  },
  time: {
    today: 'Today'
  },
  sheet: {
    close: 'Close',
    previous: 'Previous',
    next: 'Next',
    recommended: 'Recommended',
    position: (i: number, n: number) => `${i} of ${n}`,
    activeCards: (n: number) => `Active cards · ${n}`,
    needsYouLabel: (bot: string) => `Needs you · ${bot}`,
    botLabel: (bot: string) => `In flight · ${bot}`
  },
  wait: {
    waiting: (duration: string) => `waiting ${duration}`,
    stale: 'stale'
  },
  duration: {
    minutes: (n: number) => `${n}m`,
    hours: (n: number) => `${n}h`,
    days: (n: number) => `${n}d`
  },
  inFlight: {
    running: (n: number) => `${n} running`,
    ready: (n: number) => `${n} ready`,
    scheduled: (n: number) => `${n} scheduled`,
    scheduledCards: (n: number) => `${n} scheduled ${n === 1 ? 'card' : 'cards'}`,
    idle: 'Idle',
    waitingOnYou: (n: number) => `${n} waiting on you`,
    jobs: (n: number) => plural(n, 'job', 'jobs'),
    lastChecked: (time: string) => `last checked ${time}`,
    next: (time: string) => `next ${time}`,
    nextIn: (span: string) => `in ${span}`,
    runningFor: (span: string) => `running ${span}`,
    lastActivity: (text: string) => `last activity: ${text}`,
    idleQuiet: 'idle, nothing scheduled',
    failedAt: (job: string, time: string) => `${job} failed ${time}`,
    nextRun: (time: string) => `next run ${time}`,
    noActiveCards: 'No cards running or ready',
    jobsHeading: 'Scheduled jobs',
    jobsHeadingCount: (n: number) => `Scheduled jobs · ${n}`,
    lastLabel: 'Last',
    nextLabel: 'Next',
    never: 'Never',
    pausedNext: 'Paused',
    noNext: '—',
    cardRunning: 'running',
    cardReady: 'ready',
    expand: (bot: string) => `Show details for ${bot}`,
    status: {
      ok: 'ok',
      failed: 'failed',
      deliveryFailed: 'delivery failed',
      paused: 'paused',
      notRun: 'not run yet'
    }
  },
  totals: {
    waitingOnYou: (n: number) => `${n} waiting on you`,
    waitingCardsTime: (n: number) => `${n} waiting on cards/time`,
    todo: (n: number) => `${n} todo`,
    scheduled: (n: number) => `${n} scheduled`,
    done: (n: number) => `${n} done`,
    snoozed: (n: number) => `${n} snoozed`
  },
  gaps: {
    unavailable: 'unavailable',
    jobStateUnavailable: 'job state unavailable',
    savedStateUnreadable: 'saved state unreadable',
    noScheduledJobs: 'no scheduled jobs',
    cantReach: (source: string) => `Can't reach ${source}`,
    lastGood: (time: string) => `last good data ${time}`,
    notComplete: 'Counts may be incomplete.'
  },
  reports: {
    empty: 'No reports',
    unread: 'Unread',
    delivered: (time: string) => `delivered ${time}`,
    continueWith: (bot: string) => `Continue with ${bot}`,
    replyPlaceholder: (bot: string) => `Reply to ${bot}…`,
    replyDisabledRunning: 'This run is still going. You can reply once it finishes, or open the thread now.',
    fullTextUnavailable: 'Only the preview is available here. Open the thread for the full report.',
    untitled: 'Report',
    archivedHeading: 'Archived',
    loadingFull: 'Loading the full report…',
    replySent: (bot: string) => `Sent to ${bot}.`,
    replyFailed: 'Could not send the reply. Open the thread to continue.',
    archiveFailed: 'Could not mark the report read. It was not archived.',
    archivedCount: (n: number) => plural(n, 'archived report', 'archived reports'),
    // Grouped list + viewer (reports-feed "Reports are grouped by type").
    typeCount: (n: number) => plural(n, 'report type', 'report types'),
    runCount: (n: number) => plural(n, 'run', 'runs'),
    unreadCount: (n: number) => `${n} unread`,
    markAllReadTip: 'Mark every run of this report type read',
    markAllReadFailed: (n: number) => `Could not mark ${plural(n, 'run', 'runs')} read.`,
    ago: (duration: string) => `${duration} ago`,
    runInProgress: 'Run in progress',
    onlyRun: 'Only run',
    runsHeading: 'Runs',
    runsOf: (title: string) => `Runs of ${title}`,
    runsButton: 'Runs',
    latest: 'latest',
    running: 'running',
    position: (i: number, n: number) => `${i} of ${n}`,
    showOlder: (n: number) => `Show older (${n})`,
    olderRun: 'Older run',
    newerRun: 'Newer run',
    olderTip: 'Older run ( [ )',
    newerTip: 'Newer run ( ] )',
    closeReport: 'Close report',
    closeTip: 'Close (Esc)',
    reportText: 'Report text',
    runListClose: 'Close',
    keysClose: 'close',
    keysOlder: 'older',
    keysNewer: 'newer',
    loadingNotice: 'Loading the full report'
  },
  keyboard: {
    label: 'Keyboard',
    move: 'move',
    open: 'open',
    approve: 'approve',
    doneArchive: 'done / archive',
    snooze: 'snooze',
    expandRow: 'expand'
  },
  list
}

export type EnglishMessages = typeof en
