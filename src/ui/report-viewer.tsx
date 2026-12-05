// The report viewer (reports-feed "Reports open in a viewer"): a centered dialog (full screen on a phone) with the run's
// rendered markdown, the run rail (every run of the type, newest first), a header stepper, and the footer actions.
// Variant B of docs/design/reports-modal. The dialog is a sibling of the page's <main> (which is inert while it is
// open), so Tab cannot leave it; a trap on Tab keeps that true for hosts that ignore `inert`. Keys: Esc closes (the
// phone's Runs sheet first), [ older, ] newer, Up/Down move along the rail.
import { Button, Kbd, useQuery } from '@hermes/plugin-sdk'
import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { routeConnection } from '../core/gateway-types.ts'
import type { ReportVM } from '../core/page-model.ts'
import type { ReportGroupVM } from '../core/report-groups.ts'
import { nextAfterArchive, railVisibleCount } from '../core/report-groups.ts'
import { uuidV4 } from '../core/uuid.ts'
import { noteGating, replyBoxInitialState } from '../core/view-model.ts'
import { KEYS } from '../data/keys.ts'
import { useMC } from './context.tsx'
import { Markdown } from './markdown.tsx'
import { usePage } from './page-ctl.tsx'
import { RAIL_ATTR, VPHONE_ATTR } from './page-style.tsx'
import { OpenThread, ReplyBox } from './parts.tsx'
import { setUnreadLocally } from './reports.tsx'
import { color, s } from './styles.ts'
import {
  ICON_ATTR,
  RUN_ATTR,
  VACTIONS_ATTR,
  VBODY_ATTR,
  VCLOSE_ATTR,
  VHEAD_ATTR,
  VHINT_ATTR,
  VIEWER_ATTR,
  VNARROW_ATTR,
  VSTEP_ATTR,
  v
} from './viewer-style.ts'

const FOCUSABLE =
  'button:not([disabled]),a[href],textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'
const TITLE_ID = 'mc-viewer-title'
const META_ID = 'mc-viewer-meta'

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

/** Every element inside `root`, in document order (the viewer only ever looks inside its own dialog). */
function within(root: HTMLElement): HTMLElement[] {
  return [...root.getElementsByTagName('*')].filter((el): el is HTMLElement => el instanceof HTMLElement)
}

/** Keeps Tab and Shift+Tab inside `root`. */
function trapTab(e: KeyboardEvent, root: HTMLElement): void {
  const items = within(root).filter(el => el.matches(FOCUSABLE) && el.getClientRects().length > 0)
  const first = items[0]
  const last = items[items.length - 1]
  if (first === undefined || last === undefined) {
    e.preventDefault()
    root.focus()
    return
  }
  const active = document.activeElement
  if (active === null || !root.contains(active) || active === root) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
  } else if (e.shiftKey && active === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

type IconName = 'prev' | 'next' | 'close' | 'caret'

const ICON_PATHS: Record<IconName, string> = {
  prev: 'M12.5 5.5 6 12l6.5 6.5',
  next: 'M9.5 5.5 16 12l-6.5 6.5',
  close: 'M6 6l12 12M18 6 6 18',
  caret: 'M6.5 9.5 12 15l5.5-5.5'
}

/** A 24 px stroke icon for the phone viewer: the text glyphs (‹ › ✕ ▾) draw hairline strokes about 5 px wide there. */
function PhoneIcon(props: { name: IconName; size?: number }) {
  const size = props.size ?? 24
  return (
    <svg aria-hidden="true" fill="none" height={size} viewBox="0 0 24 24" width={size}>
      <path
        d={ICON_PATHS[props.name]}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.25}
      />
    </svg>
  )
}

export function ReportViewer(props: {
  group: ReportGroupVM
  run: ReportVM
  /** Switches to another run of the type (by session id). */
  onSelect: (sessionId: string) => void
  /** Closes the viewer; `viaKeyboard` is true for Esc (the row then shows its keyboard focus treatment). */
  onClose: (viaKeyboard: boolean) => void
}) {
  const { group, run } = props
  const ctl = usePage()
  const { ctx, ds, actions } = useMC()
  const narrow = ctl.narrow
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const runsBtnRef = useRef<HTMLButtonElement | null>(null)
  const sheetRef = useRef<HTMLDivElement | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [railAll, setRailAll] = useState(false)
  const profile = run.item.profile
  const route = run.item.route ?? profile
  const sessionId = run.item.session_id
  const index = group.runs.findIndex(r => r.key === run.key)
  const total = group.runs.length
  const older = group.runs[index + 1]
  const newer = group.runs[index - 1]
  const hasRail = total > 1

  // Opening a run marks that run read (and only that run), through the Inbox's own read state.
  useEffect(() => {
    if (!run.unread) return
    setUnreadLocally(profile, sessionId, false)
    actions.setRead(route, sessionId, true).catch(() => {
      setUnreadLocally(profile, sessionId, true)
    })
    // Once per run shown: marking it unread afterwards must not mark it read again.
  }, [sessionId])

  // A new run starts at the top of its text and, when stepped to, with focus on the text.
  useEffect(() => {
    if (bodyRef.current !== null) bodyRef.current.scrollTop = 0
  }, [sessionId])

  // Focus moves into the dialog on open (the report text) and the sheet closes on a run switch.
  useEffect(() => {
    bodyRef.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => setSheetOpen(false), [sessionId])

  const full = useQuery<string | null>({
    queryKey: KEYS.report(routeConnection(run.item.route), profile, sessionId),
    queryFn: () => ds.loadReportText(route, sessionId),
    staleTime: 5 * 60_000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    retry: false
  })

  const step = (to: ReportVM | undefined) => {
    if (to === undefined) return
    props.onSelect(to.item.session_id)
    bodyRef.current?.focus({ preventScroll: true })
  }

  // Keys. One listener on the dialog, always calling the latest handler.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => undefined)
  onKey.current = (e: KeyboardEvent) => {
    const dialog = dialogRef.current
    if (dialog === null) return
    if (e.key === 'Tab') {
      trapTab(e, dialog)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (sheetOpen) {
        setSheetOpen(false)
        runsBtnRef.current?.focus()
      } else props.onClose(true)
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
    if (e.key === '[' || e.key === ']') {
      e.preventDefault()
      e.stopPropagation()
      step(e.key === '[' ? older : newer)
      return
    }
    if (
      (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
      e.target instanceof HTMLElement &&
      e.target.hasAttribute(RUN_ATTR)
    ) {
      const rows = within(dialog).filter(el => el.hasAttribute(RUN_ATTR) && el.getClientRects().length > 0)
      const at = rows.indexOf(e.target)
      const to = rows[at + (e.key === 'ArrowDown' ? 1 : -1)]
      if (to !== undefined) {
        e.preventDefault()
        e.stopPropagation()
        to.focus()
      }
    }
  }
  useEffect(() => {
    const el = dialogRef.current
    if (el === null) return
    return ctx.addEventListener(el, 'keydown', e => onKey.current(e as KeyboardEvent))
  }, [ctx])

  // The phone's Runs sheet: focus the current run when it opens.
  useEffect(() => {
    if (!sheetOpen) return
    const sheet = sheetRef.current
    if (sheet === null) return
    within(sheet)
      .find(el => el.getAttribute('aria-current') === 'true')
      ?.focus({ preventScroll: true })
  }, [sheetOpen])

  const downOnScrim = useRef(false)

  const body = full.isLoading ? (
    <div>
      <p role="status" style={{ ...s.dim, margin: 0 }}>
        {ctl.t('reports.loadingFull')}
      </p>
      <div aria-hidden="true">
        <div style={v.skel('40%', 14)} />
        <div style={v.skel('96%')} />
        <div style={v.skel('90%')} />
        <div style={v.skel('93%')} />
        <div style={v.skel('60%')} />
        <div style={v.skel('35%', 14, 22)} />
        <div style={v.skel('92%')} />
        <div style={v.skel('88%')} />
      </div>
    </div>
  ) : full.data !== null && full.data !== undefined ? (
    <div style={v.markdown}>
      <Markdown text={full.data} />
    </div>
  ) : (
    <>
      <div style={v.markdown}>
        <Markdown text={run.preview} />
      </div>
      <div style={{ ...s.helper, marginTop: 10 }}>{ctl.t('reports.fullTextUnavailable')}</div>
    </>
  )

  const runList = (inSheet: boolean) => (
    <RunList
      expanded={railAll}
      group={group}
      inSheet={inSheet}
      narrow={narrow}
      onExpand={() => setRailAll(true)}
      onSelect={id => props.onSelect(id)}
      run={run}
    />
  )

  const iconBtn = (
    id: string,
    label: string,
    tip: string,
    glyph: string,
    icon: IconName,
    onClick: () => void,
    disabled = false
  ) => (
    <button
      {...{ [ICON_ATTR]: '' }}
      aria-label={label}
      disabled={disabled}
      id={id}
      onClick={onClick}
      style={v.icon(narrow)}
      title={tip}
      type="button"
    >
      {narrow ? <PhoneIcon name={icon} /> : <span aria-hidden="true">{glyph}</span>}
    </button>
  )

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the scrim closes the dialog on a pointer press outside it; Esc is the keyboard path.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes the dialog (handled on the dialog itself).
    <div
      {...{ [VIEWER_ATTR]: '' }}
      onClick={e => {
        if (e.target === e.currentTarget && downOnScrim.current) props.onClose(false)
        downOnScrim.current = false
      }}
      onMouseDown={e => {
        downOnScrim.current = e.target === e.currentTarget
      }}
      style={v.scrim(narrow)}
      {...(narrow ? { [VNARROW_ATTR]: '' } : {})}
    >
      <div
        aria-describedby={META_ID}
        aria-labelledby={TITLE_ID}
        aria-modal="true"
        ref={dialogRef}
        role="dialog"
        style={v.dialog(narrow, hasRail)}
        tabIndex={-1}
      >
        <div {...{ [VHEAD_ATTR]: '' }} style={v.head(narrow)}>
          <div style={v.titleBlock(narrow)}>
            <h2 id={TITLE_ID} style={v.title(narrow)}>
              {group.title}
            </h2>
            <div id={META_ID} style={v.meta(narrow)}>
              <span>{run.botName}</span>
              <span>·</span>
              <span>{run.deliveredLong}</span>
              <span>·</span>
              <span>{run.age}</span>
              {total === 1 ? <span style={s.tag}>{ctl.t('reports.onlyRun')}</span> : null}
            </div>
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: a group of buttons has no native element (<fieldset> is for form controls). */}
          <div
            {...{ [VSTEP_ATTR]: '' }}
            aria-label={ctl.t('reports.runsHeading')}
            role="group"
            style={v.stepper(narrow)}
          >
            {iconBtn(
              'mc-older',
              ctl.t('reports.olderRun'),
              ctl.t('reports.olderTip'),
              '‹',
              'prev',
              () => step(older),
              older === undefined
            )}
            <span aria-live="polite" style={narrow ? v.pos(true) : { ...v.pos(false), ...VISUALLY_HIDDEN }}>
              {ctl.t('reports.position', index + 1, total)}
            </span>
            {iconBtn(
              'mc-newer',
              ctl.t('reports.newerRun'),
              ctl.t('reports.newerTip'),
              '›',
              'next',
              () => step(newer),
              newer === undefined
            )}
            {narrow && hasRail ? (
              <button
                aria-controls="mc-runs-sheet"
                aria-expanded={sheetOpen}
                onClick={() => setSheetOpen(o => !o)}
                ref={runsBtnRef}
                style={{ ...v.icon(true), width: 'auto', padding: '0 12px', gap: 2, fontSize: 14, fontWeight: 500 }}
                type="button"
                {...{ [ICON_ATTR]: '' }}
              >
                {ctl.t('reports.runsButton')}
                <PhoneIcon name="caret" size={20} />
              </button>
            ) : null}
          </div>
          <span {...{ [VCLOSE_ATTR]: '' }} style={v.close(narrow)}>
            {iconBtn('mc-close', ctl.t('reports.closeReport'), ctl.t('reports.closeTip'), '✕', 'close', () =>
              props.onClose(false)
            )}
          </span>
        </div>

        {/* biome-ignore lint/a11y/useSemanticElements: a scrollable region of arbitrary content; <section> would not be a stop in the Tab order. */}
        <div
          {...{ [VBODY_ATTR]: '' }}
          aria-label={ctl.t('reports.reportText')}
          ref={bodyRef}
          role="region"
          style={v.body(narrow)}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard user must be able to scroll the report text.
          tabIndex={0}
        >
          {body}
        </div>

        <ViewerFooter
          fullLoading={full.isLoading}
          group={group}
          key={sessionId}
          onSelect={props.onSelect}
          onClose={props.onClose}
          run={run}
        />

        {hasRail && !narrow ? (
          <aside {...{ [RAIL_ATTR]: '' }} aria-label={ctl.t('reports.runsOf', group.title)} style={v.rail}>
            <div style={v.railHead}>
              <h3 style={v.railTitle}>{ctl.t('reports.runsHeading')}</h3>
              <span style={v.hint}>{total}</span>
            </div>
            {runList(false)}
          </aside>
        ) : null}

        {hasRail && narrow && sheetOpen ? (
          // biome-ignore lint/a11y/useSemanticElements: a group of buttons has no native element (<fieldset> is for form controls).
          <div
            {...{ [VPHONE_ATTR]: '' }}
            aria-label={ctl.t('reports.runsOf', group.title)}
            id="mc-runs-sheet"
            ref={sheetRef}
            role="group"
            style={v.sheet}
          >
            <div style={v.sheetHead}>
              <h3 style={v.railTitle}>
                {ctl.t('reports.runsHeading')} · {total}
              </h3>
              <Button
                onClick={() => {
                  setSheetOpen(false)
                  runsBtnRef.current?.focus()
                }}
                size="sm"
                variant="ghost"
              >
                {ctl.t('reports.runListClose')}
              </Button>
            </div>
            {runList(true)}
          </div>
        ) : null}
      </div>
    </div>
  )
}

const VISUALLY_HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  padding: 0,
  minWidth: 0
} as const

/** The run rail's list (also the phone sheet's): newest first, capped at the most recent runs with "Show older". */
function RunList(props: {
  group: ReportGroupVM
  run: ReportVM
  expanded: boolean
  inSheet: boolean
  narrow: boolean
  onExpand: () => void
  onSelect: (sessionId: string) => void
}) {
  const ctl = usePage()
  const { group, run } = props
  const index = group.runs.findIndex(r => r.key === run.key)
  const shown = railVisibleCount(group.runs.length, index, props.expanded)
  const hidden = group.runs.length - shown
  const items: ReactNode[] = group.runs.slice(0, shown).map(r => {
    const current = r.key === run.key
    const isLatest = r.key === group.latest.key
    const word = r.item.running ? ctl.t('reports.running') : isLatest ? ctl.t('reports.latest') : ''
    return (
      <li key={r.key}>
        <button
          {...{ [RUN_ATTR]: '' }}
          aria-current={current ? 'true' : 'false'}
          onClick={() => props.onSelect(r.item.session_id)}
          style={v.run(current, r.unread, props.narrow)}
          type="button"
        >
          {r.unread ? <span aria-label={ctl.t('reports.unread')} role="img" style={v.dotUnread} /> : <span />}
          <span style={v.runWhen}>{r.runLabel}</span>
          <span style={v.runWord(current)}>{word}</span>
        </button>
      </li>
    )
  })
  if (hidden > 0) {
    items.push(
      <li key="older">
        <Button onClick={props.onExpand} size="sm" style={v.more} variant="text">
          {ctl.t('reports.showOlder', hidden)}
        </Button>
      </li>
    )
  }
  return (
    <ul
      {...(props.inSheet ? {} : { [RAIL_ATTR]: '' })}
      style={props.inSheet ? { ...v.railList, padding: 0, overflow: 'visible' } : v.railList}
    >
      {items}
    </ul>
  )
}

/** Continue with <bot> (the reply box, empty and collapsed), Open thread, Mark unread, Archive / Unarchive. */
function ViewerFooter(props: {
  group: ReportGroupVM
  run: ReportVM
  fullLoading: boolean
  onSelect: (sessionId: string) => void
  onClose: (viaKeyboard: boolean) => void
}) {
  const { group, run } = props
  const ctl = usePage()
  const { actions } = useMC()
  const narrow = ctl.narrow
  const [replyOpen, setReplyOpen] = useState(false)
  const [text, setText] = useState(replyBoxInitialState().value)
  const [busy, setBusy] = useState(false)
  const lastSend = useRef<{ text: string; id: string } | null>(null)
  const gate = noteGating(text, ctl.t)
  const profile = run.item.profile
  // Writes go back through the route the item was read from.
  const route = run.item.route ?? profile
  const sessionId = run.item.session_id
  const running = run.item.running
  const canReply = !running && !props.fullLoading

  const send = async () => {
    if (gate.note === null || running) return
    // One stable submission id per message, reused if the same text is sent again after a failure.
    const prior = lastSend.current
    const id = prior !== null && prior.text === gate.note ? prior.id : uuidV4()
    lastSend.current = { text: gate.note, id }
    setBusy(true)
    try {
      await actions.submitReply(route, run.item, gate.note, id)
      lastSend.current = null
      setText('')
      ctl.toast('success', ctl.t('reports.replySent', run.bot))
      ctl.refresh('gateway')
    } catch {
      ctl.toast('error', ctl.t('reports.replyFailed'))
    } finally {
      setBusy(false)
    }
  }

  const markUnread = async () => {
    setUnreadLocally(profile, sessionId, true)
    try {
      await actions.setRead(route, sessionId, false)
    } catch {
      setUnreadLocally(profile, sessionId, false)
      ctl.toast('error', ctl.t('needsYou.sendFailed'))
    }
  }

  // Archive acts on the viewed run: the viewer moves to the next older run (else the next newer), or closes when it
  // was the only one. The move is optimistic; a failed archive puts the viewer back on this run.
  const archive = async () => {
    const next = nextAfterArchive(
      group.runs,
      group.runs.findIndex(r => r.key === run.key)
    )
    if (next !== null) props.onSelect(next.item.session_id)
    const ok = await ctl.archiveReport(route, sessionId, run.key)
    if (!ok) props.onSelect(sessionId)
    else if (next === null) props.onClose(false)
  }

  const phone = narrow ? { [VPHONE_ATTR]: '' } : {}
  // Phone: 14 px labels in the secondary ink (the kit's ghost default is a tertiary-weight 12 px, too faint to read
  // against the sheet), on the 44 px targets the VPHONE rule already gives them.
  const link: CSSProperties | undefined = narrow ? { fontSize: 14, fontWeight: 500 } : undefined
  const quiet: CSSProperties | undefined = narrow ? { ...link, color: color.secondary } : undefined
  return (
    <footer {...phone} style={v.foot(narrow)}>
      {replyOpen && canReply ? (
        <ReplyBox
          ariaLabel={ctl.t('reports.continueWith', run.bot)}
          autoFocus
          onChange={setText}
          placeholder={ctl.t('reports.replyPlaceholder', run.bot)}
          value={text}
        />
      ) : null}
      <div {...phone} {...{ [VACTIONS_ATTR]: '' }} style={v.actions(narrow)}>
        <Button
          aria-expanded={replyOpen}
          disabled={!canReply}
          onClick={() => setReplyOpen(o => !o)}
          size="sm"
          style={narrow ? { gridColumn: '1 / -1', fontSize: 14, fontWeight: 500 } : undefined}
          variant="default"
        >
          {ctl.t('reports.continueWith', run.bot)}
        </Button>
        {gate.showSend && canReply && replyOpen ? (
          <Button disabled={busy} onClick={() => void send()} size="sm" variant="default">
            {ctl.t('actions.send')}
          </Button>
        ) : null}
        <OpenThread profile={profile} sessionId={sessionId} style={link} />
        {narrow ? null : <span style={v.spacer} />}
        {run.archived ? (
          <Button
            onClick={() => void ctl.stateOp({ op: 'unarchive', key: run.key })}
            size="sm"
            style={quiet}
            variant="ghost"
          >
            {ctl.t('actions.unarchive')}
          </Button>
        ) : (
          <>
            <Button onClick={() => void markUnread()} size="sm" style={quiet} variant="ghost">
              {ctl.t('actions.markUnread')}
            </Button>
            <Button onClick={() => void archive()} size="sm" style={quiet} variant="ghost">
              {ctl.t('actions.archive')}
            </Button>
          </>
        )}
      </div>
      <div {...{ [VHINT_ATTR]: '' }} style={v.hint}>
        {narrow ? null : (
          <span>
            <Kbd>Esc</Kbd> {ctl.t('reports.keysClose')} · <Kbd>[</Kbd> {ctl.t('reports.keysOlder')} · <Kbd>]</Kbd>{' '}
            {ctl.t('reports.keysNewer')}
          </span>
        )}
        {running ? (
          <span style={{ color: color.tertiary }}>
            {narrow ? '' : ' · '}
            {ctl.t('reports.replyDisabledRunning')}
          </span>
        ) : null}
      </div>
    </footer>
  )
}
