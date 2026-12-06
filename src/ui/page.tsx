// The Mission Control page (mission-control-page): headline → since line + search + bot filter → Needs you →
// In flight → Reports → keyboard hint footer, one column at every width. Owns the queries (shared client, polling
// >= 15 s), the keyboard model, the card-write sender and the last-visit update.
import {
  Button,
  Codicon,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  host,
  Kbd,
  queryClient,
  SearchField,
  usePluginI18n,
  useQuery,
  useValue
} from '@hermes/plugin-sdk'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ApprovalItem } from '../core/classify.ts'
import { PLUGIN_ID } from '../core/ids.ts'
import type { GatewaySnapshot, StateSource, SummarySource } from '../core/page-model.ts'
import { buildPage } from '../core/page-model.ts'
import type { ReportGroupVM } from '../core/report-groups.ts'
import { resolveViewer } from '../core/report-groups.ts'
import { parseReportHash } from '../core/report-route.ts'
import type { SheetAt, SheetKind } from '../core/sheet.ts'
import { advanceAfterSend, resolveSheet, stepSheet } from '../core/sheet.ts'
import type { SnoozeChoice } from '../core/snooze.ts'
import { snoozeUntil } from '../core/snooze.ts'
import type { TotalsPart } from '../core/totals.ts'
import {
  noteGating,
  recommendedDecision,
  replyBoxInitialState,
  resumeCorrectionText,
  resumeStatusText
} from '../core/view-model.ts'
import type { StateOp } from '../data/actions.ts'
import type { Route } from '../data/host.ts'
import { errorStep, isCliFailure, isConflict, isMissingRoute } from '../data/host.ts'
import { KEYS, POLL } from '../data/keys.ts'
import { archiveReadFirst } from '../data/state-ops.ts'
import { useMC } from './context.tsx'
import { BotSheet, InFlightSection } from './in-flight.tsx'
import { NeedsYouSection, NeedsYouSheet, SnoozedSection, sendDecision, sendReview } from './needs-you.tsx'
import type { CardAction, PageCtl, ResumeFailure } from './page-ctl.tsx'
import { PageCtx } from './page-ctl.tsx'
import { EYEBROW_ATTR, KBDHINT_ATTR, NARROW_ATTR, PageStyle, TOOLBAR_ATTR } from './page-style.tsx'
import { MenuRow } from './parts.tsx'
import { currentHash, historyBack, listenUrl, pushViewerUrl, replaceViewerUrl } from './report-nav.ts'
import { ReportViewer } from './report-viewer.tsx'
import { ReportsSection } from './reports.tsx'
import { color, s } from './styles.ts'

/** True when the write posts a comment before moving the card (an accept with no note posts none). */
function wroteComment(action: CardAction): boolean {
  if (action.kind === 'resume') return action.body.text !== undefined
  if (action.kind !== 'review') return true
  return action.body.action === 'changes' || (action.body.note ?? '') !== ''
}

/** True when a failed card write names a step after the comment, so the comment was already written. */
function stepAfterComment(step: string | null): boolean {
  return step !== null && step !== 'comment'
}

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

/** A section: codicon + accent uppercase label (no count pill), an optional dim aside (In flight totals: right-aligned
 * on desktop, its own full-width block on phone), and one bordered container whose rows are separated by thin lines. */
function Section(props: {
  icon: string
  title: string
  narrow: boolean
  aside?: ReactNode
  children: ReactNode
  sectionRef?: (el: HTMLElement | null) => void
}) {
  return (
    <section ref={props.sectionRef} style={s.section}>
      <div style={s.sectionHead(props.narrow)}>
        <h2 style={s.sectionTitle}>
          <Codicon name={props.icon} size={12} />
          <span>{props.title}</span>
        </h2>
        {props.aside === undefined || props.aside === null ? null : (
          <div style={props.narrow ? s.phoneAside : s.sectionAside(false)}>{props.aside}</div>
        )}
      </div>
      <div data-mc-box="" style={s.sectionBox}>
        {props.children}
      </div>
    </section>
  )
}

/** In-flight totals on phone (design D5): a two-column grid of chips, one figure per chip, so no figure is ever
 * split across lines; "waiting on you" keeps the accent color. A not-complete note follows the chips. */
function TotalsChips(props: { parts: TotalsPart[]; note: string | null; onSnoozed: () => void }) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div data-mc-chips="" style={s.chipGrid}>
        {props.parts.map(p =>
          // The "N snoozed" chip opens the Snoozed view under Needs you (it used to be inert text).
          p.key === 'snoozed' ? (
            <button
              data-mc-chip-action=""
              key={p.key}
              onClick={props.onSnoozed}
              style={{ ...s.totalChip, background: 'transparent', cursor: 'pointer', font: 'inherit', fontSize: 12 }}
              title={p.text}
              type="button"
            >
              {p.text}
            </button>
          ) : (
            <span key={p.key} style={p.accent ? { ...s.totalChip, color: color.accent } : s.totalChip} title={p.text}>
              {p.text}
            </span>
          )
        )}
      </div>
      {props.note === null ? null : <div>{props.note}</div>}
    </div>
  )
}

export function MissionControlPage() {
  const mc = useMC()
  const { ctx, ds, actions } = mc
  const t = usePluginI18n(PLUGIN_ID)
  const viewport = useValue(host.state.viewport)
  const narrow = viewport?.narrow === true

  const summaryQ = useQuery<SummarySource>({
    queryKey: KEYS.summary,
    queryFn: ds.loadSummary,
    refetchInterval: POLL.summary
  })
  const stateQ = useQuery<StateSource>({ queryKey: KEYS.state, queryFn: ds.loadState, refetchInterval: POLL.state })
  const gatewayQ = useQuery<GatewaySnapshot>({
    queryKey: KEYS.gateway,
    queryFn: ds.loadGateway,
    refetchInterval: POLL.gateway
  })

  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => ctx.setInterval(() => setNowMs(Date.now()), 30_000), [ctx])
  const now = Math.floor(nowMs / 1000)

  // The last-visit baseline is fixed for this visit: the stored value when the page first had state.
  const [baseline, setBaseline] = useState<{ at: number | null } | null>(null)
  useEffect(() => {
    if (baseline === null && stateQ.data !== undefined) setBaseline({ at: stateQ.data.response.state.last_visit_at })
  }, [baseline, stateQ.data])

  const [bot, setBot] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [showSnoozed, setShowSnoozed] = useState(false)

  // Optimistic removal: items whose resolving write is out are left out of Needs you until a read that started
  // after the write settled is published (the in-flight entry lives exactly that long), or the write fails.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => mc.inflight.hidden())
  useEffect(() => {
    const sync = () =>
      setHidden(prev => {
        const next = mc.inflight.hidden()
        return next.size === prev.size && [...next].every(k => prev.has(k)) ? prev : next
      })
    sync()
    return mc.inflight.subscribe(sync)
  }, [mc])

  const model = useMemo(
    () =>
      buildPage({
        now,
        summary: summaryQ.data ?? null,
        state: stateQ.data ?? null,
        gateway: gatewayQ.data ?? null,
        lastVisitAt: baseline?.at ?? null,
        filter: { bot, query },
        t,
        narrow,
        hidden
      }),
    [now, summaryQ.data, stateQ.data, gatewayQ.data, baseline, bot, query, t, narrow, hidden]
  )

  // Each card item's current event from the last successful board read, before search, bot filter and snoozes.
  // A failed board read keeps the previous value: an unreadable board never says a card changed or is gone.
  const boardOk = summaryQ.data?.ok === true && summaryQ.data.summary.kanban.ok === true
  const cardEvents = useRef<ReadonlyMap<string, number | null>>(new Map())
  const boardEvents = useMemo(() => {
    if (!boardOk) return null
    const m = new Map<string, number | null>()
    for (const i of [...model.classified.needsYou, ...model.classified.snoozed]) {
      if (i.kind === 'decision' || i.kind === 'review') m.set(i.key, i.card.event_id)
    }
    return m
  }, [boardOk, model.classified])
  if (boardEvents !== null) cardEvents.current = boardEvents

  // Nav badge and the background refresh hand-off.
  useEffect(() => {
    if (!model.loading) mc.setBadge(model.badgeCount)
  }, [mc, model.loading, model.badgeCount])
  useEffect(() => {
    mc.setPageOpen(true)
    return () => mc.setPageOpen(false)
  }, [mc])

  const toast = useCallback((kind: 'error' | 'info' | 'success' | 'warning', message: string) => {
    host.notify({ kind, message })
  }, [])
  const refresh = useCallback((what: 'summary' | 'state' | 'gateway') => {
    void queryClient.invalidateQueries({ queryKey: KEYS[what] })
  }, [])

  // ── Phone sheets (mission-control-page "Phone sheets"): a Needs-you item or a bot open in a full-height sheet ──
  // `sheet` names the row it opened on; the row actually shown is resolved against the live lists on every render,
  // so a row that leaves (acted on, snoozed, resolved elsewhere) hands the sheet to its neighbour, or closes it.
  const [sheet, setSheet] = useState<SheetAt | null>(null)
  const sheetRef = useRef<SheetAt | null>(null)
  sheetRef.current = sheet
  const sheetKeys = useRef<Record<SheetKind, readonly string[]>>({ 'needs-you': [], bot: [] })
  const sheetPushed = useRef(false)
  // History.back() calls this page issued itself whose popstate has not fired yet: those never close a newer sheet.
  const sheetBacks = useRef(0)
  const sheetReturnTo = useRef<string | null>(null)
  const sheetClosedByKey = useRef(false)
  const openSheet = useCallback((kind: SheetKind, key: string) => {
    const index = sheetKeys.current[kind].indexOf(key)
    if (index < 0) return
    sheetReturnTo.current = key
    setSheet({ kind, key, index })
    // One history entry per open, so the device's Back closes the sheet (the viewer's pattern).
    if (typeof history !== 'undefined' && !sheetPushed.current) {
      history.pushState(history.state, '', typeof location === 'undefined' ? undefined : location.href)
      sheetPushed.current = true
    }
  }, [])
  const closeSheet = useCallback((viaKeyboard: boolean) => {
    sheetClosedByKey.current = viaKeyboard
    setSheet(null)
    if (sheetPushed.current && typeof history !== 'undefined') {
      sheetPushed.current = false
      sheetBacks.current += 1
      history.back()
    }
  }, [])
  const moveSheet = useCallback((kind: SheetKind, key: string) => {
    setSheet({ kind, key, index: Math.max(0, sheetKeys.current[kind].indexOf(key)) })
  }, [])
  // Back (popstate) closes the sheet the open pushed.
  useEffect(() => {
    if (typeof window === 'undefined') return
    return ctx.addEventListener(window, 'popstate', () => {
      if (sheetBacks.current > 0) {
        sheetBacks.current -= 1
        return
      }
      if (!sheetPushed.current) return
      sheetPushed.current = false
      setSheet(null)
    })
  }, [ctx])

  // ── Card writes (sent at once on click, exactly once per item and event) ──
  const tRef = useRef(t)
  tRef.current = t
  const labels = useRef(new Map<string, string>())
  const [status, setStatus] = useState<ReadonlyMap<string, string>>(new Map())
  const setStatusFor = useCallback((key: string, message: string | null) => {
    setStatus(prev => {
      if (message === null && !prev.has(key)) return prev
      const next = new Map(prev)
      if (message === null) next.delete(key)
      else next.set(key, message)
      return next
    })
  }, [])
  const [failures, setFailures] = useState<ReadonlyMap<string, ResumeFailure>>(new Map())
  const setFailure = useCallback((key: string, f: ResumeFailure | null) => {
    setFailures(prev => {
      if (f === null && !prev.has(key)) return prev
      const next = new Map(prev)
      if (f === null) next.delete(key)
      else next.set(key, f)
      return next
    })
  }, [])
  // The typed text a write consumed: put back (into an empty box only) when the write changed
  // nothing, or when only the move after the saved comment failed. Only for the event it was written for: once
  // the card shows another event (or is gone), the text is not carried into it. `saved` marks text already on
  // the card (the partial-failure case).
  const restoreDraft = useRef<(key: string, text: string | undefined, eventId: number | null, saved?: boolean) => void>(
    () => undefined
  )
  const sendCardWrite = useCallback(
    (action: CardAction, id: string, message: string) => {
      const t = tRef.current
      // In flight until the write settles and a summary read that started after it has been published:
      // controls stay disabled meanwhile, also across an unmount/remount (a remount never shows controls from
      // the cached pre-write summary), and a cancelled or replaced refetch never opens the gate early. A
      // failed re-read settles as a board gap, which shows no controls.
      // A write that resolves the item (all but Send note, which leaves the card blocked on the same event) also
      // removes it from Needs you at once (optimistic removal); a failure puts it back.
      const resolves = action.kind !== 'note'
      mc.inflight.add(id, { eventId: action.body.event_id, label: labels.current.get(id) ?? '', hidden: resolves })
      // The row that carried the resulting-status message is gone: say it once the write has succeeded.
      const confirm = (fix: string | null = null) => {
        if (fix !== null) host.notify({ kind: 'info', message: fix })
        else if (resolves && message !== '') host.notify({ kind: 'success', message })
      }
      const settle = () =>
        void mc.reconcileSummary().finally(() => {
          mc.inflight.remove(id)
          setStatusFor(id, null)
        })
      const failed = (e: unknown) => {
        mc.inflight.reveal(id)
        const step = errorStep(e)
        if (wroteComment(action) && stepAfterComment(step)) {
          // The comment is on the card (a step after it failed, or the pre-unblock re-check said so with
          // `comment_saved`): the text is never offered for a new send on a changed card.
          if (isConflict(e)) {
            host.notify({ kind: 'error', message: t('needsYou.staleChanged') })
          } else if (action.kind === 'resume') {
            // Only the unblock is left. Retry re-sends the same body: the backend skips the comment it already
            // has and runs only the unblock.
            host.notify({ kind: 'error', message: t('needsYou.resumeFailed') })
            setFailure(id, { message: t('needsYou.resumeFailed'), retry: action })
          } else {
            // The step that moves the card (unblock, complete, reopen-review) failed. The same text goes back in an
            // empty box, so choosing again rebuilds the identical body: the backend skips the comment it already
            // has and only moves the card.
            host.notify({ kind: 'error', message: t('needsYou.partialFailed') })
            restoreDraft.current(id, action.draft, action.body.event_id, true)
          }
        } else if (isConflict(e)) {
          host.notify({ kind: 'error', message: t('needsYou.staleChanged') })
          restoreDraft.current(id, action.draft, action.body.event_id)
        } else {
          // Nothing was written. Say which: the route is missing (a gateway that started before this plugin
          // version), the `hermes kanban` command failed (details are in the Hermes logs), or anything else.
          const key = isMissingRoute(e)
            ? 'needsYou.backendStale'
            : isCliFailure(e)
              ? 'needsYou.cliFailed'
              : 'needsYou.sendFailed'
          host.notify({ kind: 'error', message: t(key) })
          restoreDraft.current(id, action.draft, action.body.event_id)
        }
        settle()
      }
      switch (action.kind) {
        case 'answer':
          actions.answerCard(action.cardId, action.body).then(() => {
            confirm()
            settle()
          }, failed)
          return
        case 'review':
          actions.reviewCard(action.cardId, action.body).then(() => {
            confirm()
            settle()
          }, failed)
          return
        case 'note':
          actions.replyCard(action.cardId, action.body).then(settle, failed)
          return
        case 'resume':
          setFailure(id, null)
          actions.resumeCard(action.cardId, action.body).then(r => {
            confirm(resumeCorrectionText(action.openParents, r?.card?.status, action.bot, t))
            settle()
          }, failed)
          return
      }
    },
    [actions, mc, setFailure]
  )
  const [sending, setSending] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    const sync = () => setSending(new Map([...mc.inflight.entries()].map(([k, v]) => [k, v.label])))
    sync()
    return mc.inflight.subscribe(sync)
  }, [mc])

  // ── Leaving: advance last-visit once per visit ──
  const left = useRef(false)
  const leave = useCallback(() => {
    if (left.current) return
    left.current = true
    void mc.writeState({ op: 'set_last_visit', at: Math.floor(Date.now() / 1000) }, { optimistic: false })
  }, [mc])
  const leaveRef = useRef(leave)
  leaveRef.current = leave
  useEffect(() => {
    const offVis = ctx.addEventListener(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') leaveRef.current()
      else left.current = false
    })
    const offHide = ctx.addEventListener(window, 'pagehide', () => leaveRef.current())
    return () => {
      offVis()
      offHide()
      leaveRef.current()
    }
  }, [ctx])

  // ── Focus / expand / keyboard ──
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [keyboard, setKeyboard] = useState(false)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [replyFocus, setReplyFocus] = useState<string | null>(null)
  const [snoozeOpen, setSnoozeOpen] = useState<string | null>(null)
  const rowEls = useRef(new Map<string, HTMLElement>())
  const rootRef = useRef<HTMLElement | null>(null)
  const needsYouRef = useRef<HTMLElement | null>(null)
  // The totals' "N snoozed" chip: open the Snoozed view under Needs you and bring that section to the top.
  const openSnoozed = () => {
    setShowSnoozed(true)
    needsYouRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  // Single expanded item (needs-you-queue): expanding a Needs-you item collapses any other Needs-you item. In
  // flight and Reports rows keep expanding independently.
  const needsYouKeys = useRef<ReadonlySet<string>>(new Set())
  const expandOnly = useCallback((id: string, open: boolean) => {
    setExpanded(prev => {
      const next = new Set(prev)
      if (needsYouKeys.current.has(id)) for (const k of needsYouKeys.current) if (k !== id) next.delete(k)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])
  const toggle = useCallback((id: string) => {
    setReplyFocus(null)
    setExpanded(prev => {
      const open = !prev.has(id)
      const next = new Set(prev)
      if (open && needsYouKeys.current.has(id)) for (const k of needsYouKeys.current) next.delete(k)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const stateOp = useCallback(
    async (op: StateOp): Promise<boolean> => {
      const ok = await mc.writeState(op)
      if (!ok) host.notify({ kind: 'error', message: t('needsYou.snoozeFailed') })
      return ok
    },
    [mc, t]
  )

  const archiveReport = useCallback(
    (profile: Route, sessionId: string, key: string) =>
      archiveReadFirst(
        () => actions.setRead(profile, sessionId, true),
        () => stateOp({ op: 'archive', key }),
        () => host.notify({ kind: 'error', message: t('reports.archiveFailed') })
      ),
    [actions, stateOp, t]
  )

  // Decision/review notes live here (not in the panels) so the `a` shortcut attaches the same typed note.
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string>>(new Map())
  const setDraft = useCallback((itemKey: string, text: string) => {
    setDrafts(prev => {
      const next = new Map(prev)
      if (text === '') next.delete(itemKey)
      else next.set(itemKey, text)
      return next
    })
  }, [])

  // A note put back after a partial failure is already on the card for the event it was sent for. It belongs to
  // that event: once the card shows another event (or the item is gone), the restored text is cleared if it is
  // still unchanged, so choosing on the newer event never posts it again. Text typed over it is kept.
  const restoredFor = useRef(new Map<string, { eventId: number | null; text: string }>())

  // Never overwrites text typed since the write was queued: only an empty box gets the consumed text back, and
  // only while the card's current (unfiltered) event is the one the write was for. Saved text (the
  // partial-failure case) is recorded as belonging to that event.
  restoreDraft.current = (key, text, eventId, saved = false) => {
    if (text === undefined || text === '') return
    if (!cardEvents.current.has(key) || cardEvents.current.get(key) !== eventId) return
    setDrafts(prev => {
      if ((prev.get(key) ?? '') !== '') return prev
      if (saved) restoredFor.current.set(key, { eventId, text })
      const next = new Map(prev)
      next.set(key, text)
      return next
    })
  }

  useEffect(() => {
    // Only a successful board read decides: a card hidden by search or the bot filter keeps its restored text.
    if (boardEvents === null || restoredFor.current.size === 0) return
    const stale: { key: string; text: string }[] = []
    for (const [key, r] of restoredFor.current) {
      if (boardEvents.has(key) && boardEvents.get(key) === r.eventId) continue
      restoredFor.current.delete(key)
      stale.push({ key, text: r.text })
    }
    if (stale.length === 0) return
    setDrafts(prev => {
      let next: Map<string, string> | null = null
      for (const { key, text } of stale) {
        if (prev.get(key) !== text) continue
        next ??= new Map(prev)
        next.delete(key)
      }
      return next ?? prev
    })
  }, [boardEvents])

  // From a Needs-you sheet, an action moves the sheet on: the next item still waiting, or closed when none is left.
  // `sheetShows` is read before the action's in-flight entry is added (a hidden entry drops the row from the list);
  // `advanceSheet` is called once it is added.
  const sheetShows = useCallback((itemKey: string) => {
    const at = sheetRef.current
    // The row the sheet shows, which is a neighbour once the row it opened on has left the list.
    return at !== null && at.kind === 'needs-you' && resolveSheet(sheetKeys.current['needs-you'], at)?.key === itemKey
  }, [])
  const advanceSheet = useCallback(
    (itemKey: string, shown: boolean) => {
      if (!shown) return
      const next = advanceAfterSend(sheetKeys.current['needs-you'], itemKey, k => mc.inflight.has(k))
      if (next === null) closeSheet(false)
      else moveSheet('needs-you', next)
    },
    [mc, closeSheet, moveSheet]
  )

  const send = useCallback(
    (itemKey: string, action: CardAction, label: string, message?: string) => {
      // A card write for this item and event that is still being written is never sent again (double-click).
      if (mc.inflight.has(itemKey, action.body.event_id)) return
      const shown = sheetShows(itemKey)
      labels.current.set(itemKey, label)
      setStatusFor(itemKey, message ?? '')
      sendCardWrite(action, itemKey, message ?? '')
      advanceSheet(itemKey, shown)
    },
    [mc, sendCardWrite, setStatusFor, sheetShows, advanceSheet]
  )

  const respondApproval = useCallback(
    async (item: ApprovalItem, choice: 'once' | 'deny') => {
      const itemKey = item.key
      if (mc.inflight.has(itemKey)) return
      // Optimistic removal, as for card writes: hidden from the click until a post-answer gateway read is published.
      const label = tRef.current(choice === 'once' ? 'actions.allow' : 'actions.deny')
      const shown = sheetShows(itemKey)
      mc.inflight.add(itemKey, { eventId: null, label, hidden: true })
      advanceSheet(itemKey, shown)
      try {
        await actions.respondApproval(item.route ?? item.profile, item.sessionId, item.approval.request_id, choice)
      } catch {
        mc.inflight.reveal(itemKey)
        host.notify({ kind: 'error', message: tRef.current('needsYou.respondFailed') })
      }
      void mc.reconcileGateway().finally(() => mc.inflight.remove(itemKey))
    },
    [actions, mc, sheetShows, advanceSheet]
  )

  // Retry sends at once, like the first send. It carries no draft: the text is already on the card, so a 409
  // does not put it back in the box.
  const retryResume = useCallback(
    (itemKey: string) => {
      const f = failures.get(itemKey)
      if (f === undefined) return
      const { draft: _consumed, ...retry } = f.retry
      const t = tRef.current
      send(itemKey, retry, t('actions.retryResume'), resumeStatusText(retry.resume, retry.bot, retry.openParents, t))
    },
    [failures, send]
  )

  // A failure belongs to the block event it was sent for: once the card shows a newer event, it is dropped.
  useEffect(() => {
    for (const [key, f] of failures) {
      const vm = model.needsYou.find(i => i.key === key)
      if (vm !== undefined && vm.item.kind === 'decision' && vm.item.card.event_id !== f.retry.body.event_id) {
        setFailure(key, null)
      }
    }
  }, [failures, model, setFailure])

  const copy = useCallback((text: string, select?: () => void) => {
    const manual = () => {
      select?.()
      host.notify({ kind: 'info', message: tRef.current('needsYou.copyManually') })
    }
    const clip = typeof navigator === 'undefined' ? undefined : navigator.clipboard
    if (clip === undefined || typeof clip.writeText !== 'function') {
      manual()
      return
    }
    clip.writeText(text).then(() => host.notify({ kind: 'success', message: tRef.current('needsYou.copied') }), manual)
  }, [])

  const snooze = useCallback(
    (itemKey: string, choice: SnoozeChoice) => {
      setSnoozeOpen(null)
      expandOnly(itemKey, false)
      void stateOp({ op: 'snooze', key: itemKey, until: snoozeUntil(choice, Math.floor(Date.now() / 1000)) })
    },
    [stateOp, expandOnly]
  )

  const openThread = useCallback(
    (sessionId: string | null, profile: string | null, fallbackPath?: string) => {
      if (sessionId === null) {
        if (fallbackPath !== undefined) host.navigate(fallbackPath)
        else host.notify({ kind: 'info', message: t('needsYou.noThread') })
        return
      }
      if (typeof host.openSession !== 'function') {
        host.notify({ kind: 'info', message: t('needsYou.openThreadUnavailable') })
        return
      }
      host
        .openSession(sessionId, { ...(profile === null ? {} : { profile }), intent: 'tab' })
        .catch(() => host.notify({ kind: 'error', message: t('needsYou.openThreadUnavailable') }))
    },
    [t]
  )

  const filterToBot = useCallback((b: string) => {
    setBot(b)
    needsYouRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [])

  const order = useMemo(
    () => [
      ...model.needsYou.map(i => i.key),
      ...model.bots.filter(b => !b.quietIdle).map(b => `bot:${b.bot}`),
      ...model.reportGroups.map(g => g.key),
      ...(showArchived ? model.archivedGroups.map(g => g.key) : [])
    ],
    [model, showArchived]
  )

  needsYouKeys.current = new Set(model.needsYou.map(i => i.key))

  // The sheet shows only on a phone and resolves against the live lists (see `sheet`).
  const botRows = useMemo(() => model.bots.filter(b => !b.quietIdle), [model.bots])
  sheetKeys.current = {
    'needs-you': model.needsYou.map(i => i.key),
    bot: botRows.map(b => `bot:${b.bot}`)
  }
  const shown = narrow ? resolveSheet(sheetKeys.current[sheet?.kind ?? 'needs-you'], sheet) : null
  const sheetOpen = shown !== null && sheet !== null
  // A sheet that has nothing left to show (queue emptied, or the window widened) is closed for good, history included.
  const sheetGone = sheet !== null && shown === null && !model.loading
  useEffect(() => {
    if (!sheetGone) return
    closeSheet(false)
  }, [sheetGone, closeSheet])
  // Focus goes back to the row that opened the sheet (by id, surviving re-renders).
  const wasSheetOpen = useRef(false)
  useEffect(() => {
    if (sheetOpen) {
      wasSheetOpen.current = true
      return
    }
    if (!wasSheetOpen.current) return
    wasSheetOpen.current = false
    const id = sheetReturnTo.current
    sheetReturnTo.current = null
    if (sheetClosedByKey.current) setKeyboard(true)
    sheetClosedByKey.current = false
    const el = id === null ? undefined : rowEls.current.get(id)
    if (el !== undefined) {
      setFocusedId(id)
      el.focus({ preventScroll: true })
    } else rootRef.current?.focus({ preventScroll: true })
  }, [sheetOpen])

  // ── Report viewer (reports-feed "Reports open in a viewer") ──
  // `viewer` names the type (job_id) and run (session id, null = latest) being read; the URL mirrors it as
  // `#/mission-control?report=<job_id>&run=<session_id>` (deep link). The group and run are resolved from the live
  // model on every render, so an archive or a poll that removes them closes or moves the viewer.
  const [viewer, setViewer] = useState<{ jobId: string; runId: string | null } | null>(null)
  const pushedUrl = useRef(false)
  const returnTo = useRef<string | null>(null)
  const closedByKey = useRef(false)
  const groupByKey = useMemo(() => {
    const m = new Map<string, ReportGroupVM>()
    for (const g of [...model.reportGroups, ...model.archivedGroups]) m.set(g.key, g)
    return m
  }, [model.reportGroups, model.archivedGroups])
  const target = useMemo(
    () =>
      viewer === null ? null : resolveViewer(model.reportGroups, model.archivedGroups, viewer.jobId, viewer.runId),
    [viewer, model.reportGroups, model.archivedGroups]
  )

  const applyUrl = useCallback(() => {
    const r = parseReportHash(currentHash())
    if (r === null) pushedUrl.current = false
    setViewer(r === null ? null : { jobId: r.report, runId: r.run })
  }, [])
  // The deep link on load, and Back / Forward / a hand-edited hash afterwards.
  useEffect(() => {
    applyUrl()
    return listenUrl((t, type, fn) => ctx.addEventListener(t, type, fn), applyUrl)
  }, [ctx, applyUrl])

  const openReport = useCallback((g: ReportGroupVM) => {
    returnTo.current = g.key
    // An archived type has no live group, so its run is named; a live type opens its latest run.
    const runId = g.archived ? g.latest.item.session_id : null
    setViewer({ jobId: g.jobId, runId })
    pushedUrl.current = true
    pushViewerUrl(g.jobId, runId)
  }, [])
  const closeReport = useCallback((viaKeyboard: boolean) => {
    closedByKey.current = viaKeyboard
    if (pushedUrl.current) {
      // Back pops the entry the open pushed; the URL listener then clears the viewer.
      pushedUrl.current = false
      historyBack()
    } else {
      replaceViewerUrl(null, null)
    }
    setViewer(null)
  }, [])
  const selectRun = useCallback(
    (sessionId: string) => {
      if (viewer === null) return
      setViewer({ jobId: viewer.jobId, runId: sessionId })
      const group = target?.group
      replaceViewerUrl(
        viewer.jobId,
        group !== undefined && group.latest.item.session_id === sessionId ? null : sessionId
      )
    },
    [viewer, target]
  )

  // A deep link that names no report (or a type that has since lost every run) leaves the list: the URL is cleaned
  // once the first load is complete, so a slow load does not discard the link.
  const viewerGone = viewer !== null && target === null && !model.loading
  useEffect(() => {
    if (!viewerGone) return
    pushedUrl.current = false
    replaceViewerUrl(null, null)
    setViewer(null)
  }, [viewerGone])

  // Focus goes back to the row that opened the viewer (by id, so it survives the list re-rendering), else the
  // first row. A keyboard close shows the row's keyboard focus treatment.
  const viewerOpen = target !== null
  const wasOpen = useRef(false)
  useEffect(() => {
    if (viewerOpen) {
      wasOpen.current = true
      return
    }
    if (!wasOpen.current) return
    wasOpen.current = false
    const id = returnTo.current ?? order.find(k => k.startsWith('reportgroup:')) ?? null
    returnTo.current = null
    if (closedByKey.current) setKeyboard(true)
    closedByKey.current = false
    const el = id === null ? undefined : rowEls.current.get(id)
    if (el !== undefined) {
      setFocusedId(id)
      el.focus({ preventScroll: true })
    } else rootRef.current?.focus({ preventScroll: true })
  }, [viewerOpen, order])

  const failedSessions = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of model.classified.failedRunReports) m.set(`job:${r.profile}:${r.job_id}`, r.session_id)
    return m
  }, [model])

  const ctl: PageCtl = {
    t,
    narrow,
    now,
    focusedId,
    keyboard,
    isExpanded: id => expanded.has(id),
    // A report type opens its viewer; every other row expands in place.
    activate: id => {
      setFocusedId(id)
      const g = groupByKey.get(id)
      if (g !== undefined) openReport(g)
      else if (narrow && needsYouKeys.current.has(id)) openSheet('needs-you', id)
      else if (narrow && id.startsWith('bot:')) openSheet('bot', id)
      else toggle(id)
    },
    openReport,
    openReply: id => {
      setFocusedId(id)
      expandOnly(id, true)
      setReplyFocus(id)
    },
    replyFocus,
    setFocused: setFocusedId,
    registerRow: (id, el) => {
      if (el === null) rowEls.current.delete(id)
      else rowEls.current.set(id, el)
    },
    snoozeOpen,
    setSnoozeOpen,
    status,
    sending,
    failures,
    retryResume,
    draft: key => drafts.get(key) ?? replyBoxInitialState().value,
    setDraft,
    send,
    respondApproval,
    snooze,
    stateOp,
    archiveReport,
    openThread,
    copy,
    toast,
    refresh,
    filterToBot
  }

  // The latest key handler, registered once on the page root through ctx.addEventListener.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined)
  onKey.current = (e: KeyboardEvent) => {
    // Tab is keyboard use too: show the focus treatment for rows reached by Tab.
    if (e.key === 'Tab') setKeyboard(true)
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
    const idx = focusedId === null ? -1 : order.indexOf(focusedId)
    const focusRow = (id: string | undefined) => {
      if (id === undefined) return
      setFocusedId(id)
      setKeyboard(true)
      const el = rowEls.current.get(id)
      el?.focus({ preventScroll: true })
      el?.scrollIntoView({ block: 'nearest' })
    }
    const vm = model.needsYou.find(i => i.key === focusedId)
    switch (e.key) {
      case 'j':
        e.preventDefault()
        focusRow(order[Math.min(order.length - 1, idx + 1)])
        return
      case 'k':
        e.preventDefault()
        focusRow(order[Math.max(0, idx - 1)])
        return
      case 'Enter': {
        const onRow = e.target === rootRef.current || [...rowEls.current.values()].includes(e.target as HTMLElement)
        if (!onRow || focusedId === null) return
        e.preventDefault()
        setKeyboard(true)
        ctl.activate(focusedId)
        return
      }
      case 'a': {
        if (vm === undefined || sending.has(vm.key)) return
        const item = vm.item
        // The same builders as the buttons: the option's full text and the typed note go with the choice.
        if (item.kind === 'decision') {
          const b = recommendedDecision(item.ask, t)
          if (b === null) return
          e.preventDefault()
          sendDecision(ctl, vm, item, b, noteGating(ctl.draft(vm.key), t).note)
        } else if (item.kind === 'review' && item.recommendation !== null) {
          e.preventDefault()
          sendReview(
            ctl,
            vm,
            item,
            item.recommendation,
            t(item.recommendation === 'accept' ? 'actions.accept' : 'actions.requestChanges')
          )
        }
        return
      }
      case 'e': {
        // On a report type, `e` acts on its latest run (archive it, or unarchive it under Show archived).
        const group = groupByKey.get(focusedId ?? '')
        if (group === undefined) return
        const report = group.latest
        e.preventDefault()
        if (group.archived) void stateOp({ op: 'unarchive', key: report.key })
        else {
          // The row stays while the type has other runs; otherwise focus moves to its neighbor.
          if (group.runs.length === 1) focusRow(order[idx + 1] ?? order[idx - 1])
          void archiveReport(report.item.route ?? report.item.profile, report.item.session_id, report.key)
        }
        return
      }
      case 's':
        if (vm === undefined) return
        e.preventDefault()
        expandOnly(vm.key, true)
        setSnoozeOpen(vm.key)
        return
    }
  }
  useEffect(() => {
    const root = rootRef.current
    if (root === null) return
    root.focus({ preventScroll: true })
    return ctx.addEventListener(root, 'keydown', e => onKey.current(e as KeyboardEvent))
  }, [ctx])

  const botLabel = bot === null ? t('page.allBots') : bot

  return (
    <PageCtx.Provider value={ctl}>
      {/* While the viewer is open the page behind it is locked: no scroll, and inert (no Tab, no clicks). */}
      <div style={viewerOpen || sheetOpen ? { ...s.scroller, overflowY: 'hidden' } : s.scroller}>
        <main
          aria-label={t('page.title')}
          inert={viewerOpen || sheetOpen}
          onPointerDown={() => setKeyboard(false)}
          ref={rootRef}
          style={s.page(narrow)}
          tabIndex={-1}
          {...(narrow ? { [NARROW_ATTR]: '' } : {})}
        >
          <PageStyle />
          <div {...{ [EYEBROW_ATTR]: '' }} style={s.eyebrowRow}>
            <span style={s.eyebrow}>{t('page.eyebrow')}</span>
            <span style={{ display: 'flex', gap: 14 }}>
              <button onClick={() => host.navigate('/kanban')} style={s.link} type="button">
                {t('page.boardLink')}
              </button>
              <button onClick={() => host.navigate('/cron')} style={s.link} type="button">
                {t('page.jobsLink')}
              </button>
            </span>
          </div>
          <h1 style={s.headline(narrow)}>{model.loading ? t('page.loading') : model.headline}</h1>
          <div {...{ [TOOLBAR_ATTR]: '' }} style={s.toolbar(narrow)}>
            <div style={s.sinceLine}>
              {model.since}
              {model.savedStateLabel === null ? null : (
                <span style={{ color: color.secondary }}>
                  {model.since === null ? '' : ' · '}
                  {model.savedStateLabel}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: narrow ? '1 1 auto' : '0 0 auto' }}>
              <div style={{ flex: '1 1 auto', minWidth: narrow ? 0 : 220 }}>
                <SearchField
                  onChange={setQuery}
                  onClear={() => setQuery('')}
                  placeholder={t('page.searchPlaceholder')}
                  value={query}
                />
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="ghost">
                    {botLabel}
                    <Codicon name="chevron-down" size={12} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setBot(null)}>
                    <MenuRow>{t('page.allBots')}</MenuRow>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {model.botOptions.map(b => (
                    <DropdownMenuItem key={b} onSelect={() => setBot(b)}>
                      <MenuRow>{b}</MenuRow>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <Section
            aside={
              model.oldestWait === null ? undefined : (
                <span style={model.oldestAged ? { color: color.stale } : undefined}>
                  {t('needsYou.oldest', model.oldestWait)}
                </span>
              )
            }
            icon="inbox"
            narrow={narrow}
            sectionRef={el => {
              needsYouRef.current = el
            }}
            title={t('sections.needsYou')}
          >
            <NeedsYouSection
              empty={model.needsYouEmpty}
              failedSessions={failedSessions}
              gaps={model.needsYouGaps}
              items={model.needsYou}
            />
            <SnoozedSection
              count={model.snoozedCount}
              items={model.snoozed}
              onToggle={() => setShowSnoozed(v => !v)}
              open={showSnoozed}
            />
          </Section>

          <Section
            aside={
              narrow && model.totalsParts !== null ? (
                <TotalsChips note={model.totalsNote} onSnoozed={openSnoozed} parts={model.totalsParts} />
              ) : (
                model.totals
              )
            }
            icon="pulse"
            narrow={narrow}
            title={t('sections.inFlight')}
          >
            <InFlightSection compact={model.needsYouEmpty} gap={model.inFlightGap} rows={model.bots} />
          </Section>

          <Section
            aside={model.reportGroups.length > 0 ? t('reports.typeCount', model.reportGroups.length) : undefined}
            icon="mail"
            narrow={narrow}
            title={t('sections.reports')}
          >
            <ReportsSection
              archivedGroups={model.archivedGroups}
              gaps={model.reportsGaps}
              groups={model.reportGroups}
              loading={model.loading}
              onToggleArchived={() => setShowArchived(v => !v)}
              showArchived={showArchived}
            />
          </Section>

          {/* The j/k/Enter hint is for a keyboard: not rendered on a phone (and hidden on any touch-only device). */}
          {narrow ? null : (
            <footer {...{ [KBDHINT_ATTR]: '' }} style={s.footer}>
              <span>
                <Kbd>j</Kbd> <Kbd>k</Kbd> {t('keyboard.move')}
              </span>
              <span>
                <Kbd>Enter</Kbd> {t('keyboard.open')}
              </span>
              <span>
                <Kbd>a</Kbd> {t('keyboard.approve')}
              </span>
              <span>
                <Kbd>e</Kbd> {t('keyboard.doneArchive')}
              </span>
              <span>
                <Kbd>s</Kbd> {t('keyboard.snooze')}
              </span>
            </footer>
          )}
        </main>
        {shown === null || sheet === null ? null : sheet.kind === 'needs-you' ? (
          <NeedsYouSheet
            failedSessions={failedSessions}
            items={model.needsYou}
            onClose={closeSheet}
            onStep={d => {
              const k = stepSheet(sheetKeys.current['needs-you'], shown.index, d)
              if (k !== null) moveSheet('needs-you', k)
            }}
            shown={shown}
          />
        ) : (
          <BotSheet
            onClose={closeSheet}
            onStep={d => {
              const k = stepSheet(sheetKeys.current.bot, shown.index, d)
              if (k !== null) moveSheet('bot', k)
            }}
            rows={botRows}
            shown={shown}
          />
        )}
        {target === null ? null : (
          <ReportViewer group={target.group} onClose={closeReport} onSelect={selectRun} run={target.run} />
        )}
      </div>
    </PageCtx.Provider>
  )
}
