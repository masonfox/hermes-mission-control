# Mission Control — Design Brief (v0.1, for mockups)

## 1. The problem
Mason runs a small team of AI agents (Hermes bots): a **chief of staff** (default), plus specialists **ops** (homelab infra), **dev** (software), and **librarian** (ebook library curation). They coordinate on a shared kanban board and run scheduled jobs (crons) that produce reports.

Today the signal is scattered: blocked cards live on the board, cron reports land in a cron-only Inbox (and some bots' reports land nowhere visible), questions waiting on Mason sit inside individual chats. Mason has no single place to answer: **"What needs me, and is everything else moving?"**

## 2. Who it's for and how it's used
- One user: Mason. He is the director, not the operator. Bots do the work; he decides.
- **Pop-in usage**: opened a few times a day, often for under 60 seconds. Must answer "anything need me?" at a glance, before any scrolling.
- Occasional **deep sessions**: reading a report, making a decision, replying to a bot.
- Surfaces: Hermes **web app** (desktop browser) and Hermes **Desktop** app, as a full page tab in the left sidebar. **Phone browser** must be usable (pop-in check + quick reply).

## 3. Design principles
1. **Needs-me first.** Anything waiting on a human decision is above the fold, always.
2. **Decision-ready, not raw.** Every item that needs Mason shows the ask + the bot's recommendation, so he can often decide from the row itself.
3. **Quiet when healthy.** If nothing needs him, say so plainly (calm empty state), and don't manufacture alarm.
4. **Conversation is the action.** Opening any item lands in a real chat thread where he can reply, ask a follow-up, or tell a bot what to do.
5. **Roll up, don't replicate.** It's a summary layer over the kanban board and chats, not a second board.

## 4. Content model (what appears on the page)

### A. Needs you (top priority)
Items waiting specifically on Mason. Types:
- **Decision / input** — a card blocked because a bot needs Mason's answer. Show: card title, bot, how long it's waited, the question, the bot's recommendation, quick actions (approve rec / reply / open).
- **Review** — a finished card waiting for Mason's sign-off.
- **Approval** — a bot paused mid-task asking permission to run something.
- **Failure** — a scheduled job that failed or a crashed task (lower urgency than decisions; often the chief of staff handles it).
Signals to design for: age (>48h waiting = stale, visually escalated), count badge in the sidebar nav.
NOT here: cards blocked on another card or on time (those are "in flight / waiting", not on Mason).

### B. In flight (tailored roll-up)
What the team is doing, grouped **by bot** (default, ops, dev, librarian). Per bot: counts (running / ready / waiting / scheduled), the 1–3 active cards with a one-line latest status, and health (idle, working, stuck). Collapsed by default to a single line per bot; expand for detail. Optional "done recently" line (what was completed since last visit) is valuable.

### C. Reports
Output from scheduled jobs across all bots (daily executive briefing, weekly review, book-dock triage, infra scout, etc.).
- Unread first; each shows job name, bot, time, a 1–2 line preview.
- Opening one shows the full report and lets Mason **continue the conversation** with the bot that wrote it ("dig into item 3", "do the recommended fix").
- Mark read / archive. Recurring reports could group by job (latest + history).

### D. Since you were last here (optional, explore)
A compact delta: "3 cards done, 1 new decision, 2 new reports." Could be a header strip instead of a section.

## 5. Key interactions
- One-tap **approve the recommendation** on a decision item (with confirmation/undo).
- **Reply inline** without leaving the page (expand row → short text box), or open the full thread.
- **Snooze** a needs-you item (later today / tomorrow / next week).
- Filter by bot; search.
- Keyboard: j/k move, enter open, e done/archive, s snooze (desktop).
- Cards are always named **"Card title (t_id)"**, never a bare id.

## 6. Realistic sample data (use in mockups)
Card titles, ids, bots and job names are real. Ages, questions, recommendations and the ops running card are illustrative placeholders.
Board right now: ~6 blocked, 4 todo, 2 scheduled, 101 done. Cards by bot: ops 43, librarian 31, default 24, dev 15.
Needs you:
- "Preview native-scan duplicates: Fear and Trembling and The Essential Kierkegaard (t_3b3fb006)" — librarian — 2d — "Merge or keep both editions?" — Rec: keep both, link as related.
- "[librarian/series-audit] missing_index (7 member(s)) (t_c5270358)" — librarian — 5d (stale)
- "Check for a natural upcoming ingest and capture before/after staging trace (t_01c3db15)" — librarian — 1d
Reports: Daily Executive Briefing (7:00, unread), Blocked column groomer (hourly), Weekly chief-of-staff review (Sun 18:00), BookOrbit Book Dock Triage (librarian, 9:00), ops infra scout (every 4h).
In flight: ops — 1 running ("Migrate Honcho DB backup to NAS snapshot"); dev — 1 ready; librarian — idle, 4 blocked on Mason.

## 7. Constraints
- Must look native to Hermes: theme variables only (light + dark, user skins), Hermes component kit (badges, buttons, tabs, status dots, codicons). No hard-coded colors.
- Lives in the main content pane; the existing chat sidebar stays on the left.
- Read-heavy; every write goes through the bot conversation or a confirmed quick action.

## 8. What we want from Claude Design
Produce **3 distinct directions** at desktop width, each with a phone view of the top section:
1. **Triage queue** — email-like single list, needs-you pinned on top, sections below.
2. **Briefing page** — newspaper/exec-brief layout: headline status line, then decision cards, then bot roll-up and reports.
3. **Columns / cockpit** — three columns (Needs you | In flight | Reports) side by side, dense.
For each: the healthy (nothing needs me) state, a busy state using the sample data, and an expanded decision item showing inline reply + "approve recommendation."

## 9. Open questions (for refinement, not blocking mockups)
- Should failures appear in Needs you, or only after the chief of staff fails to resolve them?
- Is "Since you were last here" a section, a header strip, or omitted?
- Does the existing native Inbox page get replaced or remain as the Reports detail view?
- Phone: full parity or check-and-reply only?
