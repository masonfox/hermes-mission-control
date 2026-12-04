# DESIGN.md — Mission Control tokens and components (as built)

Extracted from `src/ui/styles.ts`, `src/ui/page-style.tsx`, `src/ui/parts.tsx`, `src/ui/reports.tsx`,
`src/core/view-model.ts` (`ROW_TOKENS`) and, for report markdown, `src/ui/markdown.tsx` + the `data-mc-md` rules in
`page-style.tsx` (both on PR #6 / branch `mc-report-markdown`, not yet on `main`).
No DESIGN.md existed. Nothing here is new; this is what the prototype lifts.

**The plugin ships no colors.** Every color is a Hermes host theme variable (`var(--ui-*)`), so light, dark and
custom skins all apply. The hex values below are the dark values from the repo's own harness
(`scripts/harness/harness.css`, copied from the Hermes "nous dark" preset). The prototype defines the same variable
names with these values, so the build card can paste its CSS and it will resolve against the real host.

## Surface

Reports is a **Monitor -> Inspect** surface. The list is a glanceable digest (which report types exist, which have
something new, which failed). The viewer is a drill-in on one document. It is not a "Decide / Learn" surface:
no hero, no feature tiles.

## Color tokens (dark values from the harness)

| Variable | Dark | Role |
|---|---|---|
| `--ui-base` | host ink (foreground) | NOT a canvas: `--ui-text-primary` derives from it. Never use it as a background. |
| `--ui-bg-chrome` | `#17181b` | page pane background |
| `--ui-bg-elevated` | `#202226` | reply field fill |
| `--ui-bg-quaternary` | `#23252a` | recessed panel: code, table head, inline code, recommend panel |
| `--ui-text-primary` | `#e8e9ec` | titles, strong text |
| `--ui-text-secondary` | `#b4b7bf` | body text |
| `--ui-text-tertiary` | `#868a94` | meta lines, eyebrows, chevrons |
| `--ui-text-quaternary` | `#5d616a` | ids, neutral dots |
| `--ui-stroke-secondary` | `#3a3d44` | section box border |
| `--ui-stroke-tertiary` | `#2a2c31` | row separators, table borders, hr |
| `--ui-accent` | `#6ea8fe` | "waiting on you": unread dot, section eyebrows, links, focus |
| `--ui-red` | `#f0686a` | failure only |
| `--ui-yellow` | `#e5b345` | stale only |
| `--ui-green` | `#4fc483` | ok / running |
| `--ui-row-hover-background` | `#1b1d21` | row hover |
| `--ui-row-active-background` | `#1d2633` | expanded / selected row tint |
| `--ui-shadow` | `#00000080` | overlay shadow (and the scrim in this design) |

Semantic rule (from `styles.ts`): amber means stale only, accent means "waiting on you", red means failure.
The design keeps it: unread = accent dot, failed run = red dot, nothing else is colored.

## Type

- Family: host default (`inherit`). Mono: `var(--font-mono, ui-monospace, monospace)`.
- Page text 13px / 1.45. Headline 21px (18 narrow) / 600.
- Section eyebrow: 11px / 600 / letter-spacing 1.2px / uppercase / accent.
- Field label: 11px / 600 / 0.6px / uppercase / tertiary.
- Row title: 13px / 500 (600 when unread). Meta: 12px tertiary. Phone title: 15px / 1.35. Id: 11px quaternary.
- Report markdown (`data-mc-md`): body 13px / 1.5, h1 17, h2 15, h3 14, h4-6 13, all 600 primary; table 12px; code 12px mono.

## Shape, spacing, motion

- Page: `max-width: 880px`, padding `28px 32px 40px` (`16px 16px 32px` narrow). Section gap 24px.
- Radii: 6 (section box, code block, panels), 4 (inline code, tags, chips), 999 (dots, pills). No 8+ radii.
- Borders: 1px only. Section box `1px solid stroke-secondary`; row separators `1px solid stroke-tertiary`;
  last row has none.
- Row head: `padding 10px 12px`, flex, gap 8. Report row grid: `14px | 1fr` (fixed unread-dot column so read and
  unread titles align).
- Unread dot: 7px accent circle. Failure dot: 6px red. Bot status dot: 6px (8px phone).
- Shadows: none in the page today. The only elevation tokens are `--ui-shadow` and surface steps.
- Motion: chevron rotate 120ms ease. That is all. No loops, no entrance theater.
- Touch: phone action rows have a 44x44 minimum (`data-mc-phone-actions`).

## Components the design reuses

| Component | Source | Notes |
|---|---|---|
| Section box + eyebrow header | `s.sectionBox`, `s.sectionTitle` | one bordered container per section |
| Row | `parts.tsx Row` | `role=button`, `tabIndex=0`, Space toggles, `aria-expanded` |
| Row focus (keyboard only) | `ROW_TOKENS` | 2px inset accent bar + 1px `stroke-secondary` ring, offset 2px |
| Row expanded tint | `ROW_TOKENS.tint` | `--ui-row-active-background` |
| Status pill | `s.jobPill(tone)` | 11px 600, 1px border mixed 55% tone, 16% tone fill, 6px leading dot |
| Tag | `s.tag` | 11px 600 secondary, 1px stroke, radius 4, 16px line |
| Button | kit `Button` | variants `default`, `ghost`, `text`; size `sm` |
| Reply field | `ReplyBox`, `[data-mc-field]` | elevated fill, 1px tertiary border, accent border + outline on focus |
| Report markdown | `markdown.tsx` | tables and code scroll in their own box; no raw HTML; http(s)/mailto links only |
| Keyboard keys | `j/k` move, `Enter` open, `e` done/archive | page-level handler, ignores typing targets |

## Keyboard behaviour today

`j`/`k` move row focus, `Enter` toggles, `e` archives a focused report, `s` snoozes. Focus treatment appears only
after Tab or a j/k press (`keyboard` flag). The handler returns early while typing (`isTyping`).

## Data shape the design relies on

`InboxItem` = `{ profile, session_id, job_id, job_name, delivered_at, preview (280 chars), unread, running }`.
`ReportVM` adds `title, bot, botName, delivered, archived`. Full text comes from `ds.loadReportText(route, sessionId)`
(`session.transcript`), cached 5 min per `KEYS.report(...)`.

- **Group key = `job_id`** (stable); `job_name` is the display label.
- **There is no `status` field.** "Failed run" is not representable today. See SPEC open question Q3.
- **There is no run summary field.** A one-line summary has to come from `preview`. See SPEC Q4.
