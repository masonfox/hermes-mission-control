# SPEC — Reports grouped by type, latest run in a viewer, history inside it

Status: **design for review.** No `src/` changes. Prototype: `prototype.html` (open directly; Tweaks panel bottom-left
switches variant and state). Tokens: `DESIGN.md`. Screenshots: `screenshots/`.
Card: t_8aefc505. Depends on PR #6 (markdown rendering, branch `mc-report-markdown`) being merged first, because the
viewer renders through `src/ui/markdown.tsx`.

> **Surface: Monitor -> Inspect.** The list is a glanceable digest of report *types*; the viewer is a drill-in on one
> document. Density and fast scanning beat a hero. Reaching for hero + cards here would be the wrong surface.

Prototype scope: list, viewer, history (rail, stepper, popover), deep link, focus trap, Esc, read state and Mark unread,
and all states in section 4 except "running" are real and interactive. `Archive`, `Open thread`, `Send` and the
reply box contents are visual only. Report text is **real** for the Daily Executive Briefing (Dec 2, 3, 4 runs, from
`~/.hermes/cron/output/fb33ded40c55/`) and the Weekly chief-of-staff review (Dec 2); older briefing runs, the Book
Dock Triage and the ops infra scout runs are labeled fixtures. Dates assume "now" = Fri Dec 4 2026, 11:30 AM.

## 1. What changes, in five lines

1. The Reports section lists **one row per report type** (grouped by `job_id`), not one row per run.
2. Each row shows the **latest run**: title, bot, delivered time, run count, unread dot, failed pill, one-line summary.
3. Clicking a row opens the **latest run in a centered modal** (880px max, same width as the page), not an inline expand.
4. **Prior runs are a rail inside the modal** (newest first, unread and failed marked); `[`/`]` or the arrows step through them.
5. The viewer has a **deep-linkable URL**, closes with Esc, returns focus to the row, and becomes a full-screen sheet on phones.

## 2. Variants (all in the prototype)

| | A. Conservative | **B. Strong-fit (recommended)** | C. Divergent |
|---|---|---|---|
| Container | Centered modal | Centered modal | Right drawer, 560px |
| History | `‹ 3 of 14 ›` stepper + `Runs ▾` popover | **Permanent 216px run rail** + stepper | Stepper + `Runs ▾` popover |
| Page behind | dimmed, hidden | dimmed, hidden | dimmed, left ~half still visible |
| Costs | History needs a click; failed runs invisible until opened | Rail takes 216px of the 880 (text column ~620px) | Drawer covers the list rows' right side, so the list is half-readable and not usable; 560px is narrow for the 8-10 column tables reports contain; no more useful than a modal because the scrim blocks the list anyway |
| Screenshot | `13-a-modal-stepper.png`, `14-a-history-popover.png` | `02`-`10`, `20`-`24` | `15-c-right-drawer.png` |

(A split-pane master/detail was considered and dropped: the Mission Control pane is 880px max, so list + a readable
document side by side does not fit, and Mason asked for a modal.)

### Recommendation: B, modal with a run rail

- **Modal, not drawer.** The drawer's one advantage is keeping the list visible. Here it cannot: the page is 880px and
  the scrim blocks the list anyway, so the drawer would pay narrow-document cost for nothing. Reports are read once,
  start to finish, then dismissed; that is a modal's job. Deep links and Esc give back the "stay in context" feel.
- **Rail, not popover.** History is a first-class requirement. A rail shows *all* prior runs, their dates, and which
  failed or are unread without a click, which is exactly the "did anything go wrong this week" scan. A popover hides it.
  The rail scrolls independently, so 14 or 140 runs behave the same.
- **Rail collapses on phone** to a `Runs ▾` bottom sheet inside the full-screen viewer (same list, 44px rows).
- **Single-run reports hide the rail** and show an "Only run" tag, so the layout never shows an empty rail.
- Cost accepted: the reading column is ~620px at 880. Tables and code scroll inside their own box (already how
  `markdown.tsx` behaves), so a narrower column does not break them.

## 3. Layout

### 3.1 Reports section (list)

Same section box as today: accent eyebrow `REPORTS`, one bordered container (1px `stroke-secondary`, radius 6),
rows separated by `stroke-tertiary`. Aside text on the right of the section header: "4 report types".

Group row (button, full width, `padding 10px 12px`, grid `14px | 1fr`, chevron at the right edge):

```
[dot]  Title (500; 600 if any run unread)  [Failed pill, only if latest run failed]
       bot · latest delivered · N runs [· M unread when M > 1]
       one-line summary (secondary, single line, ellipsis)                                         ›
```

- Unread dot: existing 7px accent dot, shown when **any** run of the type is unread.
- Status: a **Failed** pill (existing `jobPill('bad')`) only when the *latest* run failed. No pill for ok. Red is
  failure only; no green dot is added (calm list; ok is the default).
- Delivered time uses the existing `formatClock` vocabulary ("7:01 AM", "Wed 11:48 AM", "Nov 27 7:01 AM"); the exact
  time is in the `title` tooltip.
- Summary: see 5.4. For a failed latest run: `Run failed: <first line of error>`. For a running latest run:
  `Run in progress`.
- Order: groups with any unread run first, then by latest run time, newest first (same rule as today, applied to groups).
- Keyboard focus treatment unchanged: 2px inset accent bar + 1px ring, shown only in keyboard mode.
- Archived reports: the existing "Show archived" toggle stays; an archived run is hidden from its group, and a group
  with no visible runs disappears (see Q5).

### 3.2 Viewer (variant B)

```
┌───────────────────────────────────────────────┬──────────────────┐
│ Title                       ‹   ›   ✕         │ RUNS          14 │
│ bot · Fri, Dec 4 · 7:01 AM · 4h ago  [Failed] │ ● Fri Dec 4, 7:01 AM  latest
├───────────────────────────────────────────────┤   Thu Dec 3, 7:01 AM
│                                               │   …
│  rendered markdown (scrolls)                  │ ● Fri Nov 27, 7:01 AM failed
│                                               │   …
├───────────────────────────────────────────────┤                  │
│ [Continue with bot] [Open thread →]  Mark unread  Archive       │
│ Esc close · [ older · ] newer                  │                  │
└───────────────────────────────────────────────┴──────────────────┘
```

- Dialog: `width min(880px,100%)`, `height min(88vh,840px)`, radius 6, 1px `stroke-secondary`, background
  `--ui-bg-chrome`, shadow `0 16px 48px var(--ui-shadow)`. Scrim: `var(--ui-shadow)`. Body scroll locked while open.
- Header: title 15px/600; meta line 12px tertiary (bot, full date, age, status pill, "Only run" tag when n = 1);
  stepper `‹` older, `›` newer (disabled at the ends), then close `✕`. Arrow glyphs point along the rail (down the rail
  = older = left), and both carry `aria-label`s ("Older run" / "Newer run") and tooltips with the key.
- Rail: `--ui-bg-elevated` background (never `--ui-base`, which is the host ink colour), 1px left border. Row = marker | date | state word. Marker: red 6px dot for failed,
  accent 7px dot for unread, none otherwise. State word: `latest`, `failed`, or `running`. Current run: active tint
  (`--ui-row-active-background`), primary text, 600 weight, `aria-current="true"`. Date format is always
  weekday + date + time ("Fri Dec 4, 7:01 AM") so same-day runs never look alike.
- Body: markdown through `markdown.tsx`. Reading size 14px / 1.55 inside the viewer (13px in-row today); tables 12.5px.
  Tables get a 1px frame and scroll sideways inside it; code blocks scroll sideways; nothing widens the dialog.
- Footer (sticky): `Continue with <bot>` (expands the existing `ReplyBox`), `Open thread →`, `Mark unread`, `Archive`.
  The reply box starts empty and collapsed (it was always-open in the inline panel; collapsing it keeps the document the
  focus). Keyboard hint line is hidden on touch widths.

Variants A and C use the same header/body/footer; history is the stepper plus a `Runs ▾` popover (300px, anchored
under the header; bottom sheet on phone).

## 4. States

| State | List | Viewer | Screenshot |
|---|---|---|---|
| Normal, unread latest | accent dot, bold title | opens latest; marks that run read | `01`, `02` |
| All read | no dots, regular weight | | `01` (Weekly) |
| Empty (no reports) | existing copy "No reports", headline "No reports yet" | n/a | `11-empty.png` |
| Loading list | 4 static skeleton bars in the box (no shimmer) | n/a | `12-loading-list.png` |
| Loading report text | row stays | header and rail render immediately; body shows "Loading the full report…" + static skeleton lines; actions disabled except Open thread/Archive/Mark unread | `09-b-loading.png` |
| Preview only (full text unavailable) | | preview rendered + existing copy "Only the preview is available here. Open the thread for the full report." | `10-b-preview-only.png` |
| Very long report | | body scrolls; header, rail, footer stay put; scroll position resets to top on run switch | `04`, `05` |
| Wide table / long code | | each scrolls inside its own framed box; dialog never scrolls sideways | `08`, `23` |
| Many prior runs (14) | "14 runs" | rail scrolls on its own; `3 of 14` in stepper on phone | `02`, `22` |
| Single-run type | "1 run" | no rail; "Only run" tag; stepper both disabled | `04` |
| Latest run failed | red Failed pill + `Run failed: ...` summary | notice card (red-tinted border) with error text; no reply; body empty otherwise; footer keeps Open thread, Mark unread, Archive | `07`, `24` |
| Failed run in history | | same notice; rail row has red dot + `failed` | `06` |
| Running latest run | `Run in progress` | existing copy "This run is still going. You can reply once it finishes."; reply disabled | not in prototype data |
| Mobile 390px | summary stays one line | full-screen sheet, title + close row, stepper row, `Runs ▾` bottom sheet, 3-up footer actions at 44px min | `20`-`24` |

## 5. Interactions

### 5.1 Open / close
- Click or Enter/Space on a group row opens the **latest** run. (Not "first unread": predictable beats clever.
  Unread older runs show in the rail.)
- Esc closes the viewer. If the `Runs` popover is open (A, C, phone), Esc closes only the popover first.
- Scrim click and `✕` close. Browser Back closes (open = `pushState`).
- On close, focus returns to the row that opened it (by report id, so it survives list re-render).

### 5.2 History navigation
- Rail row click, `‹`/`›`, and `[` (older) / `]` (newer) all switch run. Switching replaces history state
  (`replaceState`, so Back still closes the viewer in one step, not 14).
- Switching run resets body scroll to the top, moves focus to the report body (stepper) or keeps it on the rail row
  (rail click), and marks the new run read.
- Up/Down arrows move between rail rows when the rail has focus.
- Shortcuts are ignored while typing in the reply field (existing `isTyping` rule).

### 5.3 Read state
- Opening a run marks **that run** read (same `setRead` + optimistic `setUnreadLocally` as today). The group dot clears
  when no run is unread. `Mark unread` marks the viewed run unread and the group dot returns.

### 5.4 One-line summary rule
The gateway's `preview` is the first 280 characters of the **raw markdown** (`# Executive Briefing - 2026-12-04
**Decision required.** ## Executive Summary Gateway is running...`), which is unusable as a summary as-is. Rule used in
the prototype: strip markdown syntax, skip heading lines, return the first line with at least 40 characters, else the
last line. For the real briefing this yields "Gateway is running and the Notes mount is present. Honcho is the one
soft spot...". Single line, ellipsis, secondary color.

### 5.5 Deep link
`#/mission-control?report=<job_id>&run=<session_id>`. `run` is omitted for the latest run. Loading a URL with a
`report` opens the viewer; an unknown `report` falls back to the list; an unknown `run` falls back to the latest.
`hashchange`/`popstate` open and close the viewer. See Q7: the host's hash router must tolerate the query part.

## 6. Accessibility

- Viewer is `role="dialog"`, `aria-modal="true"`, labelled by the title, described by the meta line.
- Focus moves into the dialog (report body, `tabindex=0`) on open, is trapped with Tab/Shift+Tab, returns to the row on close.
- Group row accessible name: "<title>, <bot>, latest <time>, <N> runs[, unread][, latest run failed]".
- Rail rows are buttons with full-date names and `aria-current`; unread/failed dots have `role="img"` + labels.
- State is never color-only: failed = pill text / "failed" word, unread = bold + dot with label.
- `aria-live="polite"` on the "n of N" position text.
- Scrollable tables are focusable regions (`role="region"`, label "Table, scrolls sideways").
- Focus rings: accent 1px outline for controls; row keyboard treatment unchanged.
- Motion: none beyond the existing 120ms chevron rotate; nothing to disable for `prefers-reduced-motion`.
- Contrast: all text uses existing tokens; secondary meta stays at `--ui-text-tertiary` as elsewhere on the page
  (a pre-existing property of the host theme; flagged in Q10 rather than changed here).
- Touch: every control in the phone viewer is >= 44x44px (measured in the prototype at 390px: smallest control 44px).

## 7. Acceptance criteria

A build card is verifiable against these. "Fixture" = harness scenario with >= 3 report types, one with >= 14 runs,
one with a single run, one whose latest run failed.

**List**
1. AC1 Reports shows exactly one row per distinct `job_id`; the same job's runs never appear as separate rows.
2. AC2 Each row shows title, bot, latest-run delivered time, run count ("1 run" singular), and a one-line summary.
3. AC3 The unread dot shows iff at least one run of that type is unread; title weight is 600 iff the dot shows.
4. AC4 A Failed pill shows iff the latest run failed; no other status color appears in the list.
5. AC5 Order: types with any unread run first, then by latest run time descending.
6. AC6 The summary is one line at 390px and 1100px (ellipsis, no wrap) and never raw markdown syntax (`#`, `**`).
7. AC7 No reports: "No reports". Loading: skeleton rows, no layout shift when data arrives (row heights unchanged).

**Viewer: open/close**
8. AC8 Click or Enter on a row opens a modal with the latest run; there is no inline expand left in Reports.
9. AC9 Esc closes it; with a popover open, Esc closes only the popover. Back button closes it.
10. AC10 After close, focus is on the row that opened it (also after the list re-rendered).
11. AC11 While open, Tab/Shift+Tab never leave the dialog; background scroll is locked.
12. AC12 Dialog is <= 880px wide and <= 88vh tall at desktop; full-screen (100vw x 100vh, radius 0) at <= 640px.

**Viewer: history**
13. AC13 The rail lists every prior run of the type newest first, with weekday + date + time; current run has `aria-current`.
14. AC14 Clicking a rail row, `‹`/`›`, and `[`/`]` each switch runs; stepper buttons disable at the first/last run.
15. AC15 Switching run resets body scroll to top, updates the URL without adding history entries, and marks the run read.
16. AC16 Failed and unread runs are marked in the rail by marker AND word/bold, not color alone.
17. AC17 A type with one run shows no rail and an "Only run" tag; stepper is fully disabled.
18. AC18 With 100 runs the rail scrolls on its own and the dialog height does not change.

**Content**
19. AC19 Body renders via the existing sanitized markdown (no `dangerouslySetInnerHTML`); the 2026-12-04 briefing renders with headings, lists, inline code and the scorecard table.
20. AC20 A table wider than the dialog scrolls inside its own frame; a long code line scrolls inside its block; the dialog body never scrolls sideways (assert `scrollWidth <= clientWidth` on the body).
21. AC21 Failed run: red-bordered notice with the error text, reply control absent, Open thread / Mark unread / Archive present.
22. AC22 Loading text: header and rail are present immediately, body shows "Loading the full report…". Preview-only: preview + the existing unavailable copy.
23. AC23 Running run: reply disabled with the existing running copy.

**Actions**
24. AC24 `Continue with <bot>` reveals the existing reply box (empty); Send behaves as today (same `submitReply` idempotency); typing `[`, `]`, `j`, `k` in it does nothing else.
25. AC25 `Mark unread` marks the viewed run unread and restores the group dot; `Archive` archives the viewed run and the viewer moves to the next-older run, or closes when none remain.

**Deep link**
26. AC26 Opening `#/mission-control?report=<job_id>` opens that type's latest run after a full reload; adding `&run=<session_id>` opens that run; unknown ids fall back as in 5.5.
27. AC27 Reload on a deep link keeps the user on Mission Control (does not redirect to a new chat session).

**Accessibility / phone**
28. AC28 The dialog has the roles/labels in section 6; an automated axe-style check reports no serious violations.
29. AC29 At 390px every interactive control inside the viewer measures >= 44x44px (Playwright `boundingBox`, same method as the existing tap-target check) and the viewer has no horizontal overflow.
30. AC30 Dark, light and the preset skin all render (theme variables only; no hard-coded colors; `scripts/visual/contrast.mjs` still passes).

**Regression**
31. AC31 `npm run visual` desktop-diff stays zero for Needs you and In flight (this change touches Reports only).
32. AC32 No console errors in any state above.

## 8. Findings from reading the source (the build card must plan for these)

- **No run status exists.** `InboxItem` has no ok/failed field, so a "failed run" cannot be rendered today. The
  "infra scout failed 11:00 AM" text in the In-flight frame comes from the cron job state, not the report item. Options
  in Q3.
- **`preview` is raw markdown** (5.4); the summary has to be derived.
- **Grouping key** is `job_id`; two jobs with the same `job_name` stay separate. An empty `job_name` falls back to the
  existing "Report" label, and groups by `job_id`.
- **How many runs the gateway returns per job is unknown** (inbox list size / retention). The design copes with 1 to
  100+, but if it returns only the last N across all jobs, a quiet job's history will be short. Verify in the build card.
- `docs/visual-checks/built/frame-1.png` shows a one-line summary under each report row, but `reports.tsx` today
  renders title, bot, time only ("the report text lives solely in the expansion"). The code wins; the summary line is
  therefore a change to a documented decision (Q4).
- The report text itself repeats card titles inside bold list leads (e.g. "Webapp preference-sync audit: Webapp
  preference-sync baseline audit..."), which reads poorly in any viewer. That is an `exec-brief` prompt issue, not a
  Mission Control one; worth passing to default.

## 9. Open questions for Mason

1. **Q1 Variant.** Go with B (modal + run rail)? Alternative if you want less chrome: A (stepper + popover).
2. **Q2 Order.** Keep "unread types first, then newest" (proposed, matches today), or pure newest-first?
3. **Q3 Failed runs.** The data has no status. Options: (a) v1 ships without the failed treatment; (b) the plugin
   derives failure from the cron job's last-run state and maps it to the group (needs a data change and may not map to
   a specific run); (c) the gateway adds a status to inbox items. Recommend (a) for the first build, then (b).
4. **Q4 Summary line.** This reverses the earlier "title/bot/time only" rule for collapsed rows. Recommend yes, using
   the derived rule in 5.4; it is what makes a grouped list scannable.
5. **Q5 Archive.** Proposed: archive acts on the viewed run; a type disappears when all its runs are archived. Or: an
   "Archive all earlier runs" action in the viewer, since daily reports pile up?
6. **Q6 Reply on old runs.** `Continue with <bot>` on an older run continues that run's session. Allow (proposed) or
   restrict to the latest run?
7. **Q7 Deep link.** Is a query inside the `#/mission-control` hash acceptable to the host router, given the earlier
   reload bug (t_48979450)? The build card must prove AC27 first; fallback is `#/mission-control/reports/<job_id>/<run>`.
8. **Q8 Read semantics.** Opening the latest run marks only that run read (proposed). Alternative: opening a type marks
   all its runs read. Proposed keeps older unread runs discoverable via the rail.
9. **Q9 History depth.** Cap the rail at the most recent 30 with "Show older", or show all?
10. **Q10 Contrast.** Meta and hint text use `--ui-text-tertiary` (#868a94 on #17181b, about 5:1) like the rest of the
    page. Keep, or raise inside the viewer only?

## 10. Slop self-audit

Score is out of 10 (10 = maximum slop). Run against the **current Reports page** and against the **prototype
(variant B)**, source and screenshots, before polishing.

| Tell | Before (flat list + inline expand) | After (B) |
|---|---|---|
| 1 Tech gradient | no | no |
| 2 Generic tech hue | no (host blue accent, themed) | no |
| 3 Feature-tile grid | no | no |
| 4 Accent rail | no (2px bar is keyboard-focus only) | no (same focus bar, kept) |
| 5 Unearned blur | no | no |
| 6 Monument stat | no | no |
| 7 Icon topper | no | no |
| 8 Center stack | no | no |
| 9 Default type | **yes** (inherits host font) | **yes, intentional**: font is the host's; not changed |
| 10 Wrong surface | **yes** (a long structured document read inside a row accordion) | no (list = Monitor, viewer = Inspect) |
| **Score** | **2 / 10** | **1 / 10** |

The score barely moves because the page was never sloppy; it already had a disciplined visual vocabulary. The real
defect was compositional (tell 10), and that is the one thing the redesign fixes. Tell 9 is a deliberate non-fix: a
plugin should not override the host's type. The audit did drive three concrete repairs after the first prototype pass:
the duplicate "Open thread" on failed runs, the stray latest-only label duplicating the header, and the unlabeled red
dot (now a word).

## 11. Pilot notes

**Context I lacked**
- Any existing design doc or token file. I had to reverse-engineer `DESIGN.md` from `styles.ts`, `page-style.tsx` and
  the harness CSS. (The existing `docs/design/mission-control-design-*.md` briefs are product briefs, not tokens.)
- The real Hermes host token values: the plugin ships none. I used the harness's copy of the "nous dark" preset, so
  hex values are right for the harness and a correct stand-in for the live theme, not verified against it.
- A screenshot of the live Reports page. The committed frames are design-era and disagree with the source (summary line).
- Whether PR #6 is merged (it is not on `main`; I read `markdown.tsx` from its branch).
- Data limits: run retention per job, and any run-status field. Both turned out to be the biggest build risks.

**What I had to guess**
Grouping key (`job_id`), dialog size, rail width and date format, the summary-derivation rule, the 14px reading size,
the hash parameter names, "open latest" rather than "open first unread", per-run read/archive semantics, and the
phone footer layout. All are logged as ACs or open questions above.

**Clarifying questions needed:** 0 asked (headless card, no live user), **10 left open** as decisions in section 9.
In a live session I would have asked Q3, Q4 and Q7 first, because those change scope, not looks.

**What the skill helped with**
- *Surface-first* gave an immediate answer to "inline expand is wrong": the list and the document are different
  surfaces. It also killed the instinct to add a hero or summary cards.
- *Read the source first* is where the value came from. It surfaced the missing status field, the raw-markdown preview,
  the grouping key and the hash-router constraint. None of those are visible in a screenshot.
- The *three-variant* rule forced a real alternative (drawer) and a real argument against it, instead of one design
  with two recolors.
- The state checklist and the "verify with real screenshots" rule caught real bugs: focus returned to the wrong row,
  the phone header wrapped the close button onto its own line, the Tweaks button overlapped the phone footer.

**What it hindered**
- It is tuned for greenfield artifacts. On a brownfield app with a locked vocabulary, the 10-tell score is close to
  uninformative (2 -> 1). Surface-first is the useful half of the audit.
- "Ask concise questions" does not fit a headless kanban card; I had to convert questions into open questions.
- It has no guidance for obtaining the *real* host tokens or for designing against a data model, which is where this
  design's risk is.
- A visual-model review loop produced useful catches but also noise: it critiqued the report's own prose and misread
  which arrow means "older". Treat it as a lint pass, not as a reviewer.

**Would hosted Claude Design (/design) have materially helped?** Candidly: modestly, and not on the hard part.
It would have helped with faster visual iteration, side-by-side variant canvases, and tweaking without a build step.
The things that mattered here (exact tokens, the missing status field, preview-as-raw-markdown, the router constraint)
came from reading this repo and its data model, which hosted /design cannot see unless handed the code. It would also
not have run the verification (focus return, Esc, deep links, tap-target measurement) that found the real defects.
Where it could add real value: a human-in-the-loop polish pass after the structure is settled.

**Recommendation on a permanent design profile:** not yet. The value came from a *process* (read source, name the
surface, three variants, state matrix, ACs a build card can check), not from a separate persona. Cheaper next step: add a
"design pass" step to the `sdlc` skill for UI-heavy changes that produces this same folder (DESIGN.md, prototype, SPEC
with ACs), run by `dev`. Revisit a dedicated profile if, after the build card, we see the built UI match this spec
closely and Mason asks for design work frequently enough to justify its own context.
