// The Mission Control page (mission-control-page): headline → since line + search + bot filter → Needs you →
// In flight → Reports → keyboard hint footer, one column at every width. Owns the queries (shared client, polling
// >= 15 s), the keyboard model, the undo queue and the last-visit update.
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
import { guardStateResponse } from '../core/guards.ts'
import { botDisplayName } from '../core/headline.ts'
import { PLUGIN_ID } from '../core/ids.ts'
import type { GatewaySnapshot, StateSource, SummarySource } from '../core/page-model.ts'
import { buildPage } from '../core/page-model.ts'
import type { SnoozeChoice } from '../core/snooze.ts'
import { snoozeUntil } from '../core/snooze.ts'
import { createUndoRunner } from '../core/undo.ts'
import { noteGating, recommendedDecision, replyBoxInitialState } from '../core/view-model.ts'
import type { StateOp } from '../data/actions.ts'
import type { Route } from '../data/host.ts'
import { isConflict } from '../data/host.ts'
import { KEYS, POLL } from '../data/keys.ts'
import { applyStateOp, archiveReadFirst } from '../data/state-ops.ts'
import { useMC } from './context.tsx'
import { InFlightSection } from './in-flight.tsx'
import { NeedsYouSection } from './needs-you.tsx'
import type { HeldAction, PageCtl } from './page-ctl.tsx'
import { PageCtx } from './page-ctl.tsx'
import { ReportsSection } from './reports.tsx'
import { color, s } from './styles.ts'

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

function Section(props: {
  title: string
  aside?: ReactNode
  children: ReactNode
  sectionRef?: (el: HTMLElement | null) => void
}) {
  return (
    <section ref={props.sectionRef} style={s.section}>
      <div style={s.sectionHead}>
        <h2 style={s.sectionTitle}>{props.title}</h2>
        {props.aside}
      </div>
      {props.children}
    </section>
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

  const model = useMemo(
    () =>
      buildPage({
        now,
        summary: summaryQ.data ?? null,
        state: stateQ.data ?? null,
        gateway: gatewayQ.data ?? null,
        lastVisitAt: baseline?.at ?? null,
        filter: { bot, query },
        t
      }),
    [now, summaryQ.data, stateQ.data, gatewayQ.data, baseline, bot, query, t]
  )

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

  // ── Undo queue (10 s hold, sent exactly once; flushed once on leave) ──
  const tRef = useRef(t)
  tRef.current = t
  const labels = useRef(new Map<string, string>())
  const [pending, setPending] = useState<ReadonlyMap<string, string>>(new Map())
  const runner = useMemo(
    () =>
      createUndoRunner<HeldAction>({
        schedule: (fn, ms) => ctx.setTimeout(fn, ms),
        nowMs: () => Date.now(),
        onChange: p => setPending(new Map(p.map(x => [x.id, labels.current.get(x.id) ?? '']))),
        send: (action, id) => {
          // In flight until the write settles and the summary is re-read: controls stay disabled meanwhile. The
          // re-read runs even when the page has unmounted (an inactive query), so a remount never shows controls
          // from the cached pre-write summary. A failed re-read settles as a board gap, which shows no controls.
          mc.inflight.add(id, { eventId: action.body.event_id, label: labels.current.get(id) ?? '' })
          const settle = () =>
            void queryClient
              .invalidateQueries({ queryKey: KEYS.summary, refetchType: 'all' })
              .finally(() => mc.inflight.remove(id))
          const write =
            action.kind === 'answer'
              ? actions.answerCard(action.cardId, action.body)
              : actions.reviewCard(action.cardId, action.body)
          write.then(settle).catch(e => {
            host.notify({
              kind: 'error',
              message: isConflict(e) ? tRef.current('needsYou.staleChanged') : tRef.current('needsYou.sendFailed')
            })
            settle()
          })
        }
      }),
    [ctx, actions, mc]
  )
  const [sending, setSending] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    const sync = () => setSending(new Map([...mc.inflight.entries()].map(([k, v]) => [k, v.label])))
    sync()
    return mc.inflight.subscribe(sync)
  }, [mc])

  // ── Leaving: flush held actions, then advance last-visit once per visit ──
  const left = useRef(false)
  const leave = useCallback(() => {
    runner.flush()
    if (left.current) return
    left.current = true
    actions
      .putState({ op: 'set_last_visit', at: Math.floor(Date.now() / 1000) })
      .then(r => {
        const g = guardStateResponse(r).value
        queryClient.setQueryData<StateSource>(KEYS.state, { ok: g.ok, response: g })
      })
      .catch(() => undefined)
  }, [runner, actions])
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
  const [snoozeOpen, setSnoozeOpen] = useState<string | null>(null)
  const rowEls = useRef(new Map<string, HTMLElement>())
  const rootRef = useRef<HTMLElement | null>(null)
  const needsYouRef = useRef<HTMLElement | null>(null)

  const toggle = useCallback((id: string) => {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const stateOp = useCallback(
    async (op: StateOp): Promise<boolean> => {
      const prev = queryClient.getQueryData<StateSource>(KEYS.state)
      if (prev !== undefined) {
        queryClient.setQueryData<StateSource>(KEYS.state, {
          ...prev,
          response: { ...prev.response, state: applyStateOp(prev.response.state, op) }
        })
      }
      try {
        const g = guardStateResponse(await actions.putState(op)).value
        queryClient.setQueryData<StateSource>(KEYS.state, { ok: g.ok, response: g })
        return true
      } catch {
        if (prev !== undefined) queryClient.setQueryData<StateSource>(KEYS.state, prev)
        host.notify({ kind: 'error', message: t('needsYou.snoozeFailed') })
        return false
      }
    },
    [actions, t]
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

  const hold = useCallback(
    (itemKey: string, action: HeldAction, label: string) => {
      // A decision/review for this item and event that is still being written cannot be queued again.
      if (mc.inflight.has(itemKey, action.body.event_id)) return
      labels.current.set(itemKey, label)
      runner.enqueue(itemKey, action)
    },
    [runner, mc]
  )

  const snooze = useCallback(
    (itemKey: string, choice: SnoozeChoice) => {
      setSnoozeOpen(null)
      setExpanded(prev => {
        const next = new Set(prev)
        next.delete(itemKey)
        return next
      })
      void stateOp({ op: 'snooze', key: itemKey, until: snoozeUntil(choice, Math.floor(Date.now() / 1000)) })
    },
    [stateOp]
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
      ...model.bots.map(b => `bot:${b.bot}`),
      ...model.reports.map(r => r.key),
      ...(showArchived ? model.archived.map(r => r.key) : [])
    ],
    [model, showArchived]
  )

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
    activate: id => {
      setFocusedId(id)
      toggle(id)
    },
    setFocused: setFocusedId,
    registerRow: (id, el) => {
      if (el === null) rowEls.current.delete(id)
      else rowEls.current.set(id, el)
    },
    snoozeOpen,
    setSnoozeOpen,
    pending,
    sending,
    draft: key => drafts.get(key) ?? replyBoxInitialState().value,
    setDraft,
    hold,
    undo: key => {
      runner.undo(key)
    },
    snooze,
    stateOp,
    archiveReport,
    openThread,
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
        toggle(focusedId)
        return
      }
      case 'a': {
        if (vm === undefined || pending.has(vm.key) || sending.has(vm.key)) return
        const item = vm.item
        // The typed note goes with whichever option is chosen, here as on the buttons.
        const note = noteGating(drafts.get(vm.key) ?? '', t).note
        const withNote = note === null ? {} : { note }
        if (item.kind === 'decision') {
          const b = recommendedDecision(item.ask, t)
          if (b === null) return
          e.preventDefault()
          hold(
            vm.key,
            {
              kind: 'answer',
              cardId: item.card.id,
              body: {
                event_id: item.card.event_id,
                decision: b.decision,
                ...(b.optionLabel === null ? {} : { label: b.optionLabel }),
                ...withNote
              }
            },
            b.label
          )
          setDraft(vm.key, '')
        } else if (item.kind === 'review' && item.recommendation !== null) {
          e.preventDefault()
          hold(
            vm.key,
            {
              kind: 'review',
              cardId: item.card.id,
              body: { event_id: item.card.event_id, action: item.recommendation, ...withNote }
            },
            t(item.recommendation === 'accept' ? 'actions.accept' : 'actions.requestChanges')
          )
          setDraft(vm.key, '')
        }
        return
      }
      case 'e': {
        const report = [...model.reports, ...model.archived].find(r => r.key === focusedId)
        if (report === undefined) return
        e.preventDefault()
        if (report.archived) void stateOp({ op: 'unarchive', key: report.key })
        else {
          focusRow(order[idx + 1] ?? order[idx - 1])
          void archiveReport(report.item.route ?? report.item.profile, report.item.session_id, report.key)
        }
        return
      }
      case 's':
        if (vm === undefined) return
        e.preventDefault()
        setExpanded(prev => new Set(prev).add(vm.key))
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

  const botLabel = bot === null ? t('page.allBots') : botDisplayName(bot)

  return (
    <PageCtx.Provider value={ctl}>
      <div style={s.scroller}>
        <main
          aria-label={t('page.title')}
          onPointerDown={() => setKeyboard(false)}
          ref={rootRef}
          style={s.page(narrow)}
          tabIndex={-1}
        >
          <h1 style={s.headline(narrow)}>{model.loading ? t('page.loading') : model.headline}</h1>
          <div style={s.toolbar(narrow)}>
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
                  <DropdownMenuItem onSelect={() => setBot(null)}>{t('page.allBots')}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {model.botOptions.map(b => (
                    <DropdownMenuItem key={b} onSelect={() => setBot(b)}>
                      {botDisplayName(b)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <Section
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
          </Section>

          <Section
            aside={model.totals === null ? null : <span style={{ ...s.small, ...s.dim }}>{model.totals}</span>}
            title={t('sections.inFlight')}
          >
            <InFlightSection compact={model.needsYouEmpty} gap={model.inFlightGap} rows={model.bots} />
          </Section>

          <Section title={t('sections.reports')}>
            <ReportsSection
              archived={model.archived}
              gaps={model.reportsGaps}
              onToggleArchived={() => setShowArchived(v => !v)}
              reports={model.reports}
              showArchived={showArchived}
            />
          </Section>

          <footer style={s.footer}>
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
        </main>
      </div>
    </PageCtx.Provider>
  )
}
