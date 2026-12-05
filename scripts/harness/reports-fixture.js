// Reports-modal harness scenario (docs/design/reports-modal): the prototype's data as gateway inbox items.
// Real report text: the Daily Executive Briefing runs of Dec 2, 3 and 4 and the Weekly chief-of-staff review (from
// ~/.hermes/cron/output/). Every other run is a labeled fixture. Failed runs are left out: v1 has no failed-run
// treatment (Q3) and a failed run's report never reaches the list (classify.ts failedRunReports).
// `ago` is seconds before the scenario's "now"; the visual checks fix the clock at Fri Dec 4 2026, 11:30 AM.

export const REPORT_TYPES = [
  {
    job_id: '77c0a1e4b3d9',
    job_name: 'ops infra scout',
    profile: 'ops',
    runs: [
      {
        id: '20261204_100000_scout',
        ago: 5400,
        unread: false,
        text: "# Infra scout - 2026-12-04 10:00\n\n**1 service unhealthy.** Containers checked over SSH on foxnas.\n\n## Containers\n| Service | Host | Container | State | Uptime | CPU | Mem | Restarts | Last health check | Note |\n|---|---|---|---|---|---|---|---|---|---|\n| honcho-api | foxnas-v2.local | honcho-api | unhealthy | 38h | 2.1% | 412 MiB | 0 | HTTP unconfirmed | TCP 8000 open |\n| honcho-db | foxnas-v2.local | honcho-db | healthy | 38h | 0.8% | 280 MiB | 0 | pg_isready ok | |\n| victorialogs | foxnas-v2.local | victorialogs | healthy | 6d | 1.4% | 910 MiB | 0 | /health 200 | ~4k lines/hr from overseerr |\n\n## Command used\n```sh\nssh nas /usr/local/bin/docker ps --format '{{.Names}}\\t{{.Status}}\\t{{.Ports}}' | grep -v healthy   # long on purpose so the block has to scroll sideways instead of widening the dialog xxxxxxxxxxxxxxxxxxxx\n```\n\n*Prototype fixture: this run body is not real report text.*\n",
        real: false
      },
      {
        id: '20261204_090000_scout',
        ago: 9000,
        unread: false,
        text: "# Infra scout - 2026-12-04 09:00\n\n**All services healthy.** Containers checked over SSH on foxnas.\n\n## Containers\n| Service | Host | Container | State | Uptime | CPU | Mem | Restarts | Last health check | Note |\n|---|---|---|---|---|---|---|---|---|---|\n| honcho-api | foxnas-v2.local | honcho-api | unhealthy | 38h | 2.1% | 412 MiB | 0 | HTTP unconfirmed | TCP 8000 open |\n| honcho-db | foxnas-v2.local | honcho-db | healthy | 38h | 0.8% | 280 MiB | 0 | pg_isready ok | |\n| victorialogs | foxnas-v2.local | victorialogs | healthy | 6d | 1.4% | 910 MiB | 0 | /health 200 | ~4k lines/hr from overseerr |\n\n## Command used\n```sh\nssh nas /usr/local/bin/docker ps --format '{{.Names}}\\t{{.Status}}\\t{{.Ports}}' | grep -v healthy   # long on purpose so the block has to scroll sideways instead of widening the dialog xxxxxxxxxxxxxxxxxxxx\n```\n\n*Prototype fixture: this run body is not real report text.*\n",
        real: false
      },
      {
        id: '20261204_080000_scout',
        ago: 12600,
        unread: false,
        text: "# Infra scout - 2026-12-04 08:00\n\n**All services healthy.** Containers checked over SSH on foxnas.\n\n## Containers\n| Service | Host | Container | State | Uptime | CPU | Mem | Restarts | Last health check | Note |\n|---|---|---|---|---|---|---|---|---|---|\n| honcho-api | foxnas-v2.local | honcho-api | unhealthy | 38h | 2.1% | 412 MiB | 0 | HTTP unconfirmed | TCP 8000 open |\n| honcho-db | foxnas-v2.local | honcho-db | healthy | 38h | 0.8% | 280 MiB | 0 | pg_isready ok | |\n| victorialogs | foxnas-v2.local | victorialogs | healthy | 6d | 1.4% | 910 MiB | 0 | /health 200 | ~4k lines/hr from overseerr |\n\n## Command used\n```sh\nssh nas /usr/local/bin/docker ps --format '{{.Names}}\\t{{.Status}}\\t{{.Ports}}' | grep -v healthy   # long on purpose so the block has to scroll sideways instead of widening the dialog xxxxxxxxxxxxxxxxxxxx\n```\n\n*Prototype fixture: this run body is not real report text.*\n",
        real: false
      },
      {
        id: '20261204_070000_scout',
        ago: 16200,
        unread: false,
        text: "# Infra scout - 2026-12-04 07:00\n\n**All services healthy.** Containers checked over SSH on foxnas.\n\n## Containers\n| Service | Host | Container | State | Uptime | CPU | Mem | Restarts | Last health check | Note |\n|---|---|---|---|---|---|---|---|---|---|\n| honcho-api | foxnas-v2.local | honcho-api | unhealthy | 38h | 2.1% | 412 MiB | 0 | HTTP unconfirmed | TCP 8000 open |\n| honcho-db | foxnas-v2.local | honcho-db | healthy | 38h | 0.8% | 280 MiB | 0 | pg_isready ok | |\n| victorialogs | foxnas-v2.local | victorialogs | healthy | 6d | 1.4% | 910 MiB | 0 | /health 200 | ~4k lines/hr from overseerr |\n\n## Command used\n```sh\nssh nas /usr/local/bin/docker ps --format '{{.Names}}\\t{{.Status}}\\t{{.Ports}}' | grep -v healthy   # long on purpose so the block has to scroll sideways instead of widening the dialog xxxxxxxxxxxxxxxxxxxx\n```\n\n*Prototype fixture: this run body is not real report text.*\n",
        real: false
      },
      {
        id: '20261204_060000_scout',
        ago: 19800,
        unread: false,
        text: "# Infra scout - 2026-12-04 06:00\n\n**All services healthy.** Containers checked over SSH on foxnas.\n\n## Containers\n| Service | Host | Container | State | Uptime | CPU | Mem | Restarts | Last health check | Note |\n|---|---|---|---|---|---|---|---|---|---|\n| honcho-api | foxnas-v2.local | honcho-api | unhealthy | 38h | 2.1% | 412 MiB | 0 | HTTP unconfirmed | TCP 8000 open |\n| honcho-db | foxnas-v2.local | honcho-db | healthy | 38h | 0.8% | 280 MiB | 0 | pg_isready ok | |\n| victorialogs | foxnas-v2.local | victorialogs | healthy | 6d | 1.4% | 910 MiB | 0 | /health 200 | ~4k lines/hr from overseerr |\n\n## Command used\n```sh\nssh nas /usr/local/bin/docker ps --format '{{.Names}}\\t{{.Status}}\\t{{.Ports}}' | grep -v healthy   # long on purpose so the block has to scroll sideways instead of widening the dialog xxxxxxxxxxxxxxxxxxxx\n```\n\n*Prototype fixture: this run body is not real report text.*\n",
        real: false
      }
    ]
  },
  {
    job_id: 'bd7e41a0c9f2',
    job_name: 'BookOrbit Book Dock Triage',
    profile: 'librarian',
    runs: [
      {
        id: '20261204_090000_dock',
        ago: 9000,
        unread: true,
        text: '# Book Dock triage - 2026-12-04\n\n**3 files waiting in the dock.** Two are likely duplicates of books already in the library.\n\n| File | Format | Match | Suggested action |\n|---|---|---|---|\n| Fear and Trembling.epub | epub | exact | discard |\n| The Essential Kierkegaard.epub | epub | different edition | file |\n| unknown-scan-0042.pdf | pdf | none | retry metadata fetch |\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261203_090000_dock',
        ago: 95400,
        unread: false,
        text: '# Book Dock triage - 2026-12-03\n\n**0 files waiting in the dock.** Nothing needs a decision.\n\n| File | Format | Match | Suggested action |\n|---|---|---|---|\n| Fear and Trembling.epub | epub | exact | discard |\n| The Essential Kierkegaard.epub | epub | different edition | file |\n| unknown-scan-0042.pdf | pdf | none | retry metadata fetch |\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261202_090000_dock',
        ago: 181800,
        unread: false,
        text: '# Book Dock triage - 2026-12-02\n\n**2 files waiting in the dock.** Nothing needs a decision.\n\n| File | Format | Match | Suggested action |\n|---|---|---|---|\n| Fear and Trembling.epub | epub | exact | discard |\n| The Essential Kierkegaard.epub | epub | different edition | file |\n| unknown-scan-0042.pdf | pdf | none | retry metadata fetch |\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261201_090000_dock',
        ago: 268200,
        unread: false,
        text: '# Book Dock triage - 2026-12-01\n\n**5 files waiting in the dock.** Nothing needs a decision.\n\n| File | Format | Match | Suggested action |\n|---|---|---|---|\n| Fear and Trembling.epub | epub | exact | discard |\n| The Essential Kierkegaard.epub | epub | different edition | file |\n| unknown-scan-0042.pdf | pdf | none | retry metadata fetch |\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      }
    ]
  },
  {
    job_id: 'fb33ded40c55',
    job_name: 'Daily Executive Briefing',
    profile: 'default',
    runs: [
      {
        id: '20261204_070100_brief',
        ago: 16140,
        unread: true,
        text: '# Executive Briefing - 2026-12-04\n**Decision required.**\n\n## Executive Summary\nGateway is running and the Notes mount is present. Honcho is the one soft spot: its TCP port answers but `honcho-api` shows "unhealthy" in Docker (up 38h), and my HTTP check failed locally. Progress is mostly infra and specs (push alerting, centralized logging, ask-block contract, Mission Control plan). Two ops cards are waiting on you.\n\n## Decisions Required\n- **Webapp preference-sync audit: Webapp preference-sync baseline audit and origin hardening (t_d8aab66d)** (ASK, verbatim): needs an authenticated Webapp session for the cross-origin sync test. Options: (1) save a login in an ops browser profile via browser_vault, then ops runs the test; (2) you run the 2-browser check (steps in card comment). RECOMMEND: 1. Why: sync proof (b) can\'t be done unauthenticated; `webapp.public_url` is left unset pending your URL/HTTPS decision.\n- **Direct push alerting: ntfy + Kuma notifications + dead-man\'s switch (t_3c0d4368):** blocked needs_input. Needs you to create a Healthchecks.io account and paste the two ping URLs (I did not see a formal ask block). Recommendation: do it when convenient; the rest of the work is done first. Delay only leaves the dead-man\'s switch unbuilt.\n- **Finished PR cards wait on Mason silently ([default/adhoc] Finished PR cards wait on Mason silently (block-loop + active_pr guard) (t_cd18e5d7)):** blocked on default\'s own card. I could not read its block reason; it proposes using review instead of block for finished PRs. Treat as needing a look, not urgent.\n\n## Outcomes Delivered\n- **VERIFIED (Kanban done):** Preview native-scan duplicates (t_3b3fb006) closed with no merges. You said they are different editions, so last briefing\'s approval request is withdrawn. You can dismiss them as not-duplicates in BookOrbit.\n- **VERIFIED (Kanban done + git):** ops: Investigate noisy Overseerr logs (~4k lines/hr) in VictoriaLogs (t_10782d95). Orca AskUserQuestion deadlock ([default/adhoc] Orca agents deadlock on AskUserQuestion; replies queue forever (t_b15057f2)) and missing message_agent tool ([default/adhoc] message_agent tool missing in Desktop direct-SDK session (t_809e3e10)) closed.\n- **VERIFIED (git):** ntfy/Kuma alerting spec, tunnel-watch monitoring, centralized logging spec (VictoriaLogs+Alloy+Dozzle), and the ask-block contract (b428ddf, 90f5f45, f66c771, d46ee48).\n- Kanban totals: 142 done (40 completed in the last ~25h).\n\n## Work in Progress\n- Cover-fix chain unchanged: Implement cover-correction script for smart-scope 13 (t_ef6d88f1) scheduled; Create a librarian cron to correct missing book and or audiobook covers using this filter (t_a45eab93) and Schedule librarian cover-fix cron job (t_536976e6) todo.\n- Book Dock tracing: Trace Book Dock staging leftovers after filing or cancellation (t_b0d44166) scheduled.\n- Ops: Verify Sonarr error rate has dropped after fix (t_ef6e2cee) scheduled; [ops/ops-scout] sonarr: 320 error/fatal lines/1h (t_5e11cd68) todo, so the fix may not have held.\n- Open OpenSpec changes (5) unchanged and not reviewed.\n\n## Risks and Exceptions\n- **Honcho:** `honcho-api` Docker status "unhealthy" (up 38h). TCP 8000 open. My curl returned 000 instantly, which may be an environment issue, so the HTTP state is unconfirmed. Earlier unhealthy cards were closed but it seems to recur. Ops should recheck. I did not file a card for it, and none is open.\n- **Blocked column (3):** `blocked_monitor.py` failed here ("unable to open database file"), so I used a manual query. All three are about 12-13h old, with no LOOP flag known. Webapp preference-sync baseline audit and origin hardening (t_d8aab66d) and Direct push alerting: ntfy + Kuma notifications + dead-man\'s switch (t_3c0d4368) are NEEDS-DECISION (above). [default/adhoc] Finished PR cards wait on Mason silently (block-loop + active_pr guard) (t_cd18e5d7) is unclassified.\n- The previously reported series-audit blocked cards no longer appear blocked.\n- Briefing cron deliver target is still "inbox" while Switch exec-brief cron fb33ded40c55 deliver to Inbox (t_4a617bc6) is scheduled. Low risk.\n- NFS mounts present: book-ingest, books, read-aloud jobs, silverbullet-notes.\n\n## Proactive Discoveries\n- ops: Investigate noisy Overseerr logs (~4k lines/hr) in VictoriaLogs (t_10782d95), done. [ops/ops-scout] sonarr: 320 error/fatal lines/1h (t_5e11cd68), todo, 15h.\n- default: [default/adhoc] Finished PR cards wait on Mason silently (block-loop + active_pr guard) (t_cd18e5d7), blocked. Orca deadlock ([default/adhoc] Orca agents deadlock on AskUserQuestion; replies queue forever (t_b15057f2)) and message_agent gap ([default/adhoc] message_agent tool missing in Desktop direct-SDK session (t_809e3e10)), done.\n- Nothing auto-filed is older than 3 days and unresolved.\n\n## Today\'s Priorities\n1. **Mason:** unblock the two ops cards (Webapp preference-sync baseline audit and origin hardening (t_d8aab66d), Direct push alerting: ntfy + Kuma notifications + dead-man\'s switch (t_3c0d4368)).\n2. **Ops:** diagnose why honcho-api is unhealthy, and confirm Sonarr errors ([ops/ops-scout] sonarr: 320 error/fatal lines/1h (t_5e11cd68)).\n3. **Librarian:** cover-correction script (Implement cover-correction script for smart-scope 13 (t_ef6d88f1)).\n4. **Default:** fix the blocked_monitor.py database access error, and resolve [default/adhoc] Finished PR cards wait on Mason silently (block-loop + active_pr guard) (t_cd18e5d7).\n5. **Default:** self-discovery review on 2026-12-23.\n\n## Operational Scorecard\n| Metric | Value |\n|---|---|\n| Done (total) | 142 (40 in last ~25h) |\n| Running | 0 |\n| Blocked | 3 |\n| Todo / scheduled | 4 / 5 |\n| Awaiting human approval | 2 |\n| Review / triage | 0 / 0 |\n| Failed executions | none seen (not fully checked) |\n| Honcho | container unhealthy; HTTP unconfirmed |\n| Gateway | running (launchd ai.hermes.gateway) |\n| Model usage | not available |\n\nauto-filed ops: filed 3 / done 2 / archived 0 (open 1, stuck 0)\nauto-filed default: filed 3 / done 2 / archived 0 (open 1, stuck 0)\n\nDecision required.\n',
        real: true
      },
      {
        id: '20261203_070100_brief',
        ago: 102540,
        unread: false,
        text: "# Executive Briefing - 2026-12-03\n**Decision required.**\n\n## Executive Summary\nServices are healthy. Honcho returned HTTP 200, all NFS mounts are present (including Notes), and the gateway and dashboard are both loaded in launchd. About 71 cards finished in the last 25 hours, mostly specialist model right-sizing and the finding-to-card helper. Six librarian cards are blocked. One of them, the duplicate merges, needs your approval.\n\n## Decisions Required\n- **Approve book merges: Preview native-scan duplicates (t_3b3fb006).** Librarian previewed three merge groups and merged nothing.\n  - Group 1: #3450 into #3442.\n  - Group 2: #3440 and #3448 into #3305.\n  - Group 3: #3299 and #3302 into #3227. The alternative survivor is #3302.\n  - #3303 is a different edition and is left alone.\n  - Recommendation: reply `approve all`. Librarian re-runs each preview right before its merge. Merges are hard to undo, so skim the card comment first if unsure.\n  - Delay costs nothing but clutter.\n- The four series-audit cards (below) are blocked with no recorded reason and are about 6-24h old. They may need a decision, but I could not tell from the data. Triage is below.\n\n## Outcomes Delivered\n- **VERIFIED (git log):** dev, ops and librarian now run on claude-subscription-directsdk (sonnet), and cron and aux models were right-sized (47c89c3, 6e3b332).\n- **VERIFIED (Kanban done + git):** the shared finding-to-card helper is wired into series-audit and scout (Build the finding-to-card helper and wire series-audit and scout to it (Phases 1+2) (t_01cd8720); 17dfafa). The chief-of-staff role and decision ledger are defined (2360ce6). The card-references core patch is applied locally (36e3632).\n- **VERIFIED (Kanban done):** ops fixed a read-aloud worker exit 1 (Diagnose and fix launchd com.bookorbit.read-aloud-worker-update exit 1 (t_e99d7401)). Honcho unhealthy and \"insufficient credits\" findings were closed ([ops/ops-scout] container honcho-api unhealthy (t_cc2b1998), Triage Honcho 'insufficient API credits' memory failure (key/limit) (t_2d95dff2)). A managed-worker refusal was diagnosed ([default/adhoc] ops managed worker refused: 'Kanban execution unknown' (t_33149a4f gave u… (t_bf23371b); 979197e).\n- **REPORTED:** librarian improved metadata for low-score books (Improve metadata for books in 'Improve Metadata' scope (score < 80) (t_f1b9a8d2), [librarian/librarian-scout] 15 book(s) below metadataScore 80 (t_17df499b)).\n\n## Work in Progress\n- The cover-fix chain is unchanged: Implement cover-correction script for smart-scope 13 (t_ef6d88f1) is scheduled. Create a librarian cron to correct missing covers (t_a45eab93) and Schedule librarian cover-fix cron job (t_536976e6) are todo.\n- Book Dock tracing has moved on. Trace Book Dock staging leftovers after filing or cancellation (t_b0d44166) no longer appears blocked. Check for a natural upcoming ingest and capture before/after staging trace (t_01c3db15) is blocked as an event wait, scheduled until about 15:00 EST. The \"Write findings\" card (Write findings: documented lifecycle or reproducible app-side finding (t_cd07e69d)) is todo.\n- Open OpenSpec changes: `dev-escalation-only-review`, `general-card-references-core`, `ops-audit-mac-mini-privilege-scope`, `ops-decommission-silverbullet-ai-space`, `ops-gateway-launchd-supervision`. I did not review them.\n\n## Risks and Exceptions\nBlocked column (6, all librarian, all 6-24h, no LOOP flags):\n- Preview native-scan duplicates (t_3b3fb006): NEEDS-DECISION. See above.\n- Check for a natural upcoming ingest (t_01c3db15): WAITING on an event, no action needed.\n- Series-audit cards: Series-audit duplicate_index ([librarian/series-audit] duplicate_index (6 member(s)) (t_f1269e55)), edition_series_mismatch ([librarian/series-audit] edition_series_mismatch (6 member(s)) (t_d1d046f3)), inconsistent_series_name ([librarian/series-audit] inconsistent_series_name (7 member(s)) (t_1b0308f8)) and missing_index ([librarian/series-audit] missing_index (7 member(s)) (t_c5270358)). All are blocked with reason \"initial_status\", which suggests the filing helper creates them blocked. They are not stuck on any person. This is likely a helper quirk, so I'm flagging it for librarian to confirm. Treat as WAITING/unclassified.\n- **Briefing delivery:** the cron shows delivery \"inbox\", but the previous run's bot-chat delivery still shows queued and unconfirmed. Low risk, since the file in Notes is the source of truth.\n- The `ops-gateway-launchd-supervision` change is still open though the service is loaded, so it may need archiving (ops housekeeping).\n\n## Proactive Discoveries\nAuto-filed cards, filed in the last ~25h (all done unless noted):\n- ops: Diagnose and fix launchd com.bookorbit.read-aloud-worker-update exit 1 (t_e99d7401, done). Honcho-api unhealthy ([ops/ops-scout] container honcho-api unhealthy (t_cc2b1998), done).\n- default: Triage Honcho 'insufficient API credits' memory failure (t_2d95dff2, done).\n- librarian: Improve metadata for books in 'Improve Metadata' scope (t_f1b9a8d2, done).\n- Nothing stuck for more than 3 days. The series-audit cards have no idempotency key matching the glob and are not counted here.\n\n## Today's Priorities\n1. **Mason:** reply to approve or adjust the three merges (Preview native-scan duplicates: Fear and Trembling and The Essential Kierkegaard (t_3b3fb006)).\n2. **Librarian:** clarify why the four series-audit cards sit blocked, and capture the ingest trace (Check for a natural upcoming ingest and capture before/after staging trace (t_01c3db15)).\n3. **Librarian:** implement the cover-correction script (Implement cover-correction script for smart-scope 13 (t_ef6d88f1)).\n4. **Ops:** progress the privilege scope audit and archive the launchd change.\n5. **Default:** the self-discovery 3-week review is on 2026-12-23.\n\n## Operational Scorecard\n| Metric | Value |\n|---|---|\n| Kanban done (total) | 102 (71 completed in last 25h) |\n| Running | 0 |\n| Blocked | 6 |\n| Todo / scheduled | 4 / 2 |\n| Awaiting human approval | 1 (Preview native-scan duplicates: Fear and Trembling and The Essential Kierkegaard (t_3b3fb006)) |\n| Review or triage | 0 / 0 |\n| Failed executions | none seen (not fully checked) |\n| Honcho | HTTP 200 |\n| Gateway and dashboard | running (launchd) |\n| Model usage | not available |\n\nauto-filed ops: filed 2 / done 2 / archived 0 (open 0, stuck 0)\nauto-filed librarian: filed 2 / done 1 / archived 1 probe (open 0, stuck 0)\nauto-filed default: filed 3 / done 3 / archived 0 (open 0, stuck 0)\n\nDecision required.\n",
        real: true
      },
      {
        id: '20261202_070100_brief',
        ago: 188940,
        unread: false,
        text: '# Executive Briefing - 2026-12-02\n**Decision required.**\n\n## Executive Summary\nServices are healthy. Honcho returned HTTP 200, all NFS mounts are present (including Notes), and the dashboard and gateway are both running under launchd. The gateway cutover from the last brief is done. The self-discovery loop has shipped and its scouts are live. One card still needs you: t_b0d44166.\n\n## Decisions Required\n- **Unblock t_b0d44166 (librarian, blocked, needs_input, 6-24h old).** It needs a real ingest to observe Book Dock staging leftovers. The staging root and Book Dock were empty at the last check.\n  - Recommendation: drop a real book into ingest when convenient and tell librarian. Auto-finalize is on, so timing matters.\n  - Delay costs nothing except that the card stays open.\n  - Blocked-monitor class: WAITING / NEEDS-DECISION.\n\n## Outcomes Delivered\n- **VERIFIED (Kanban done + git):** the gateway is under launchd supervision (t_169d4cd4, t_13980e91). `launchctl list` shows `ai.hermes.gateway` (PID 95059) and `ai.hermes.dashboard`.\n- **VERIFIED:** the launchctl guard fix was applied via a scoped allowlist (t_d3b3ddc2, t_23e29049, t_44e92572; commit 0ad81e1).\n- **VERIFIED:** the Scribe skills and brief archive are done (t_3384329d; 9f15952).\n- **VERIFIED:** self-discovery loop steps 1-5 are done (t_45ea082e, t_84672ef3, t_29c7f1e6, t_28ff4ab6, t_bc494f45). The friction-report selftests deduped and closed.\n- **VERIFIED:** the ghost stack and mysql container were removed from the NAS (t_83ca0f43, t_903b5915). Tailscale and mosh are installed (t_7bfe0b19).\n\n## Work in Progress\n- Librarian cover-fix for smart-scope 13: t_ef6d88f1 is scheduled. t_a45eab93 and t_536976e6 are todo.\n- t_375496b5 is scheduled, waiting on a Hermes native-inbox release. A Monday cron checks for it.\n- Open OpenSpec changes (I did not review them): `dev-escalation-only-review`, `ops-audit-mac-mini-privilege-scope`, `ops-decommission-silverbullet-ai-space`, `ops-gateway-launchd-supervision`.\n\n## Risks and Exceptions\n- **t_b0d44166** (blocked, librarian, 6-24h, no LOOP flag): see Decisions Required.\n- **Briefing cron delivery:** the previous run is still "queued" on bot-chat and unconfirmed. Delivery is set to `local`, so this is low risk.\n- `ops-gateway-launchd-supervision` is still open as an OpenSpec change even though the service is loaded. It may need archiving. This is ops housekeeping.\n\n## Proactive Discoveries\nAuto-filed cards: 8 filed this week (4 are selftests, not listed). None are stuck. Top items:\n- ops: t_13980e91 (done). The gateway plist was installed but not loaded, and ops loaded it.\n- ops: t_d3b3ddc2 (done). It documented the launchctl guard block.\n- librarian: t_f1b9a8d2 (done). Metadata improvement for books scoring below 80.\n- ops: t_44fc2003 (archived). It flagged that mysql exited 137, and the mysql container was then removed.\n\nThe `ops-audit-mac-mini-privilege-scope` change is still the most security-relevant open item.\n\n## Today\'s Priorities\n1. **Mason/Librarian:** provide a real ingest for t_b0d44166.\n2. **Ops:** progress the privilege scope audit and archive the launchd change.\n3. **Librarian:** implement the cover-correction script (t_ef6d88f1).\n4. **Default:** keep the self-discovery scouts quiet. The 3-week review is on 2026-12-23.\n\n## Operational Scorecard\n| Metric | Value |\n|---|---|\n| Kanban done | 35 |\n| Running | 0 |\n| Blocked | 1 |\n| Todo / scheduled | 2 / 2 |\n| Review or triage | 0 |\n| Failed executions | none seen (not fully checked) |\n| Honcho | HTTP 200 |\n| Dashboard and gateway | running (launchd) |\n| Model usage | not available |\n\nauto-filed ops: filed 3 / done 2 / archived 1 (open 0, stuck 0)\nauto-filed librarian: filed 1 / done 1 / archived 0 (open 0, stuck 0)\n\nDecision required.\n',
        real: true
      },
      {
        id: '20261201_070100_brief',
        ago: 275340,
        unread: false,
        text: '# Executive Briefing - 2026-12-01\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261130_070100_brief',
        ago: 361740,
        unread: false,
        text: '# Executive Briefing - 2026-11-30\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261129_070100_brief',
        ago: 448140,
        unread: false,
        text: '# Executive Briefing - 2026-11-29\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261128_070100_brief',
        ago: 534540,
        unread: false,
        text: '# Executive Briefing - 2026-11-28\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261126_070100_brief',
        ago: 707340,
        unread: false,
        text: '# Executive Briefing - 2026-11-26\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261125_070100_brief',
        ago: 793740,
        unread: false,
        text: '# Executive Briefing - 2026-11-25\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261124_070100_brief',
        ago: 880140,
        unread: false,
        text: '# Executive Briefing - 2026-11-24\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261123_070100_brief',
        ago: 966540,
        unread: false,
        text: '# Executive Briefing - 2026-11-23\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261122_070100_brief',
        ago: 1052940,
        unread: false,
        text: '# Executive Briefing - 2026-11-22\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      },
      {
        id: '20261121_070100_brief',
        ago: 1139340,
        unread: false,
        text: '# Executive Briefing - 2026-11-21\n**No decision required.**\n\nOlder runs exist so the history list has realistic length. Real text is included for Dec 2, 3 and 4 only.\n\n*Prototype fixture: this run body is not real report text.*\n',
        real: false
      }
    ]
  },
  {
    job_id: '5e9158e10e19',
    job_name: 'Weekly chief-of-staff review',
    profile: 'default',
    runs: [
      {
        id: '20261202_114859_weekly',
        ago: 171720,
        unread: false,
        text: "# Weekly Chief-of-Staff Review: 2026-W49\n\n*Covers Nov 25 to Dec 2. This is the first review, so there's no earlier one to compare against. It ran on Wednesday instead of the usual Sunday. Board: 58 done, 6 blocked, 4 todo, 2 scheduled, 1 ready, 1 running. Saved to `Briefs/Weekly-2026-W49.md`.*\n\n**Bottom line:** A lot shipped and most of it holds when checked live. Two things need you. First, the Briefs folder in Notes is empty, so the daily briefs written there are gone. Second, the series-audit approval work now lives in two parallel places.\n\n## 1. Outcomes: VERIFIED vs REPORTED\n**VERIFIED (I checked these live today)**\n- **Gateway runs under launchd:** Put the Hermes gateway under launchd supervision (t_169d4cd4). The gateway and dashboard services both have running processes.\n- **Specialist models:** Model audit A: move dev/ops/librarian primary to claude-subscription-directsdk-experimental (t_8f8b9083). The dev, ops and librarian configs all show that provider with model sonnet.\n- **NAS cleanup:** Permanently remove the mysql container and its data from the NAS (t_903b5915) and Fully remove the ghost stack from the NAS (t_83ca0f43). No mysql or ghost containers are left on the NAS. I didn't check the data folders or the Cloudflare tunnel.\n- **GitHub reply:** Reply to GitHub comment on tome#423 about Tome-to-BookOrbit migration scripts (t_efc313de). Your comment with the gist link is live on masonfox/tome#423.\n- **Notes mount:** Add SilverBullet Notes space to NAS mount watchdog (t_9ce7f695). The mount is present. I didn't test the watchdog's remount.\n\n**PARTIAL (some claims checked, others don't hold up)**\n- **Finding-to-card helper:** Build the finding-to-card helper and wire series-audit and scout to it (Phases 1+2) (t_01cd8720).\n  - **Holds up:** the script exists, it filed 4 grouped cards that each carry their key and `approve: mason`, and there are no duplicate cards.\n  - **Doesn't hold up:** the card titles undercount their checklists.\n    - \"missing_index (7 member(s))\" (t_c5270358) has 39 checklist lines.\n    - \"inconsistent_series_name (7)\" (t_1b0308f8) has 8.\n    - That's about 59 items in total, but the backlog it was built for has only 27 high-priority findings.\n  - **Not checked:** the librarian says it tested two failure cases, but I didn't re-run either:\n    - a fixed item comes off the list only after 2 audit runs in a row no longer find it;\n    - the helper stops with an error instead of failing silently.\n\n**REPORTED only (not checked):** the other ~50 done cards, including:\n- the bookorbit-mcp v3.11.0 fixes\n- the launchctl guard fix\n- Model audit B\n- Map Book Dock staging lifecycle in code (t_7972b32a)\n\nI left the self-test cards out of the count.\n\n## 2. Decisions I made (ledger)\n- Adopted the chief-of-staff role and authority tiers. Created the `chief-of-staff` skill and patched `kanban-delegation`.\n- Added this cron and the Book ingest watcher cron. Added a \"Working with the chief of staff\" section to the specialist bots' role files.\n- Opened the helper card (t_01cd8720) and archived the design card (t_dc75711f).\n- **Logged after the fact:** a switch to Codex for one stuck librarian run, Trace Book Dock staging leftovers after filing or cancellation (t_b0d44166).\n- **Not sure about:** that Codex switch was needed because Anthropic rejected the librarian's credential. Nobody confirmed that was fixed. Today's provider change may have made it moot, but I haven't verified that.\n\n## 3. Verification failures / reopened work\n- **Helper card counts:** the titles don't match the checklists, and it's filing more than high-priority findings (see section 1). The librarian needs to follow up.\n- **Blocked column groomer:** none of its runs have reached you. Every one says \"no delivery target resolved for deliver=all\", so you never got its needs-a-decision output.\n- **Daily brief:** the 7:01 run's delivery was still queued 4.5 hours later.\n\n## 4. Friction trend\n- **Wrong status on a waiting card:** Check for a natural upcoming ingest and capture before/after staging trace (t_01c3db15) is marked blocked, but it's waiting for an event, not a person. Its own summary says so. It should be scheduled instead.\n- **Two tracks for the same work:**\n  - **Series fixes:** Correct the 27 HIGH series-audit findings (t_93f711d5) uses groups A-E. The 4 new grouped cards (t_c5270358, t_1b0308f8, t_d1d046f3, t_f1269e55) cover the same data.\n  - **Covers:** three cards cover one job:\n    - Create a librarian cron to correct missing book and or audiobook covers… (t_a45eab93, mine)\n    - Schedule librarian cover-fix cron job (t_536976e6)\n    - Implement cover-correction script for smart-scope 13 (t_ef6d88f1)\n- **Auto-filed cards:**\n  - The ops scout filed 1 card, about a launchd job exiting with an error. It was confirmed harmless and closed, and it's still exiting the same way today.\n  - The librarian scout and series audit started filing through the new helper today.\n\n## 5. Did earlier fixes hold?\n- **Gateway under launchd:** held. Both services are running.\n- **Launchd job exiting with error 1:** Confirm launchd hermes.runtime.008fd9bca371 exit 1 is benign no-op (t_716a0b06). Unchanged, as expected: still error 1, no side effects seen.\n- **Notes mount:** held, but see the Briefs risk below.\n\n## 6. Risks\n- **The daily briefs in Notes are gone.** The Briefs folder is empty and was recreated at 08:40 today by a different file owner. At the same time the Notes space was reorganized:\n  - New: `Root.md`, `Literature/`, `Maps/`, `People/`, `Permanent/` and a `.git` folder\n  - Gone: `index.md`\n\n  If you did this on purpose, fine. If not, the `.git` folder may let you restore them.\n- **Model audit C is still running:** Model audit C apply: cron + auxiliary model right-sizing on DirectSDK provider (t_7bd36295) changes the models on every cron and background task. I'll check it against its Done-means when it finishes.\n- **Hermes upgrade has no owner:** v0.23.6, which adds the cron Inbox, is out and we're on v0.23.5. Native Hermes inbox released: execute proposal for exec-brief (t_367cd9bc) can't move until someone does the upgrade.\n\n## 7. Next week\n**Priorities**\n1. Verify Model audit C (t_7bd36295).\n2. Have the librarian fix the helper's title counts and limit it to high-priority findings.\n3. Merge the duplicate series and cover cards.\n\n**Dropping:** the Native Hermes inbox card (t_367cd9bc) until ops does the upgrade.\n\n**ACTION ITEM: decisions for you**\n1. **Briefs:** was clearing them intentional? *I recommend:* if not, say so and I'll send ops a card to restore them from the Notes `.git`.\n2. **Series approvals:** give your approvals on the 4 grouped cards, not on t_93f711d5. *I recommend:* keep the 4 grouped cards as the single place for approvals and fold t_93f711d5 into them. Review the duplicate-book merges first, since they're the hardest to undo.\n3. **\"A Christmas Memory\":** finalize it in the BookOrbit UI (request 143). It's held because its match score is 53. Filing it also gives the stuck staging-trace card (t_01c3db15) the real ingest it's waiting for.\n4. **Groomer delivery:** *I recommend* sending it to the same place as the daily brief. With your OK, I'll run `hermes cron edit 3a72ecc063a7 --deliver <target>`.\n",
        real: true
      }
    ]
  }
]

/** frame3's page with the grouped-reports inbox. `opts.many`: the briefing has 100 runs. `opts.running`: the infra scout's latest run is still going. `opts.empty`: no reports. */
export function withReportGroups(base, now, opts = {}) {
  const inbox = { default: [], ops: [], dev: [], librarian: [] }
  const transcripts = {}
  for (const t of REPORT_TYPES) {
    let runs = t.runs
    if (opts.many && t.job_name === 'Daily Executive Briefing') {
      const stem = runs[runs.length - 1]
      runs = [
        ...runs,
        ...Array.from({ length: 100 - runs.length }, (_, i) => ({
          id: `2026-gen-${String(i).padStart(3, '0')}_brief`,
          ago: stem.ago + (i + 1) * 86400,
          unread: false,
          text: `# Executive Briefing - generated run ${i + 1}\n**No decision required.**\n\n*Harness fixture: not real report text.*\n`
        }))
      ]
    }
    runs.forEach((r, i) => {
      const running = opts.running === true && t.job_name === 'ops infra scout' && i === 0
      inbox[t.profile].push({
        session_id: r.id,
        job_id: t.job_id,
        job_name: t.job_name,
        delivered_at: now - r.ago,
        unread: opts.allUnread === true ? true : r.unread,
        running,
        preview: r.text.slice(0, 280)
      })
      transcripts[r.id] = r.text
    })
  }
  if (opts.empty) return { ...base, inbox: { default: [], ops: [], dev: [], librarian: [] }, transcripts: {} }
  return { ...base, inbox, transcripts }
}
