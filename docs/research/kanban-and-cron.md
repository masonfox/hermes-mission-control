# Hermes Kanban + Cron: storage, CLI verbs, plugin constraints

Source: Hermes Agent v0.23.6 at `%LOCALAPPDATA%\hermes\hermes-agent` (paths below are relative to it).
Read-only research, 2026-12-03. The live `kanban.db` was copied to a scratch dir and its schema read from the copy. The board is empty (0 rows in every table), journal_mode=`wal`. Every column below matches the live file.

---

## 1. Kanban DB

### 1.1 Location, boards, connect()

- Root: `kanban_home()` = `$HERMES_KANBAN_HOME` or else `hermes_constants.get_default_hermes_root()`. It is shared across profiles on purpose (`hermes_cli/kanban_db.py:402-410`).
- `default` board DB: `<root>/kanban.db`, kept there for back-compat. Every other board's DB is `<root>/kanban/boards/<slug>/kanban.db` (`kanban_db.py:1-6`, `413-416`, `486-492`, `564-567`).
- Board identity marker: `<root>/kanban/boards/<slug>/board.json` (`kanban_db_boards.py:20-30`). `default` always exists; its `boards/default/` dir holds metadata only. Archived boards keep a tombstone `board.json` with `"archived": true`.
- Active board resolution: context override, then `HERMES_KANBAN_BOARD`, then the `<root>/kanban/current` file (one-line slug), then `default` (`kanban_db.py:424-465`). `HERMES_KANBAN_DB` pins the file path outright (`:564-567`).
- Slug regex: `^[a-z0-9][a-z0-9\-_]{0,63}$` (`kanban_db.py:375`).
- `connect(db_path=None, *, board=None)` (`kanban_db_connect.py:715`):
  - Uses `isolation_level=None` (autocommit; writers use explicit `BEGIN IMMEDIATE` through `write_txn`).
  - Sets `timeout = busy_timeout_ms/1000` plus `PRAGMA busy_timeout` (`:58-74`). The default is `DEFAULT_BUSY_TIMEOUT_MS = 120_000` (`:35`), overridable with `HERMES_KANBAN_BUSY_TIMEOUT_MS`.
  - Sets `row_factory=sqlite3.Row` and `text_factory=_lossy_text`.
  - WAL via `apply_wal_with_fallback`, falling back to DELETE on network filesystems. It also sets `synchronous=FULL`, `wal_autocheckpoint=100`, `journal_size_limit=8388608`, `foreign_keys=ON`, `secure_delete=ON` and `cell_size_check=ON` (`:640-659`).
  - The first connect per path runs `SCHEMA_SQL` plus additive `ALTER TABLE` migrations (`:764-781`). **Connecting is therefore not read-only.** For an observer, open `file:...?mode=ro` with `uri=True`, as the fenced read path does (`:723-731`).
  - `connect_closing()` closes the fd. `with kb.connect()` does not (`:787-803`).

### 1.2 Tables (`kanban_db.py:777-984`)

`tasks`:
```sql
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT, assignee TEXT, status TEXT NOT NULL,
    priority INTEGER DEFAULT 0, created_by TEXT, created_at INTEGER NOT NULL, started_at INTEGER,
    completed_at INTEGER, workspace_kind TEXT NOT NULL DEFAULT 'scratch', workspace_path TEXT,
    branch_name TEXT, project_id TEXT, claim_lock TEXT, claim_expires INTEGER, tenant TEXT,
    result TEXT, idempotency_key TEXT, consecutive_failures INTEGER NOT NULL DEFAULT 0,
    worker_pid INTEGER, worker_started_at INTEGER, last_failure_error TEXT,
    max_runtime_seconds INTEGER, last_heartbeat_at INTEGER, current_run_id INTEGER,
    workflow_template_id TEXT, current_step_key TEXT, skills TEXT /*JSON array*/,
    model_override TEXT, provider_override TEXT, reasoning_effort TEXT, max_retries INTEGER,
    goal_mode INTEGER NOT NULL DEFAULT 0, goal_max_turns INTEGER, session_id TEXT,
    block_kind TEXT, block_recurrences INTEGER NOT NULL DEFAULT 0
    -- + completion_contract TEXT (migration-only, kanban_db_connect.py:882)
);
CREATE TABLE IF NOT EXISTS task_links (parent_id TEXT NOT NULL, child_id TEXT NOT NULL,
    PRIMARY KEY (parent_id, child_id));
CREATE TABLE IF NOT EXISTS task_comments (id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS task_events (id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id TEXT NOT NULL, run_id INTEGER, kind TEXT NOT NULL, payload TEXT /*JSON*/,
    created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS task_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL,
    profile TEXT, step_key TEXT, status TEXT NOT NULL, claim_lock TEXT, claim_expires INTEGER,
    worker_pid INTEGER, worker_started_at INTEGER, max_runtime_seconds INTEGER,
    last_heartbeat_at INTEGER, started_at INTEGER NOT NULL, ended_at INTEGER, outcome TEXT,
    summary TEXT, metadata TEXT /*JSON*/, error TEXT);
-- also task_attachments(id, task_id, filename, stored_path, content_type, size, uploaded_by, created_at)
-- and kanban_notify_subs(task_id, platform, chat_id, thread_id, ..., last_event_id, ...)
```
There is **no `updated_at` column** on `tasks`. Use `MAX(task_events.created_at)` or `MAX(task_events.id)` per task as the "last changed" signal.

### 1.3 Field semantics

- **id**: `"t_" + secrets.token_hex(4)`, giving `t_` plus 8 lowercase hex digits (`kanban_db.py:988-992`).
- **Timestamps**: every `*_at` column is INTEGER **epoch seconds** (`int(time.time())`; e.g. `:1635`, `:1812`). Readers tolerate text via `_to_epoch` (`:650`).
- **completed_at** is set by `complete_task` (`:2652-2665`) and cleared on a reopen.
- **status** (`kanban_workflow.py:114-140`): `triage`, `todo`, `scheduled`, `ready`, `running`, `blocked`, `review`, `done`, plus `archived`, which is a filter rather than a column.
- **Card to bot (`assignee`)**: free-text profile name, normalized with `hermes_cli.profiles.normalize_profile_name` (lowercased) (`kanban_db.py:1023-1029`). `default` / `ops` / `dev` / `librarian` map directly to profile names. Two other columns record who ran or created the card:
  - `task_runs.profile` is the profile that actually ran the attempt.
  - `created_by` defaults to `"user"` from the CLI.
- **block_kind**: one of `dependency`, `needs_input`, `capability`, `transient`, or NULL for a legacy or untyped block (`kanban_db.py:113`). It survives an unblock; only `complete_task` clears it (`:2661`).
- **Block event** (`block_task` / `_route_block`, `kanban_db.py:3084-3200`):
  - A `blocked` event's payload is `{"reason": str|null, "kind": str|null, "recurrences": int, "source_status": "ready"|"review"|...}`. It may add `requested_kind` and `rekind_reason` (e.g. a dependency block with no open parent is re-kinded to `needs_input`), or `classified_in_place: true` (in which case the payload is `{kind, reason, classified_in_place}`).
  - `dependency` blocks do not enter `blocked`: they land in `todo` with event kind `dependency_wait`.
  - At `BLOCK_RECURRENCE_LIMIT=2` same-kind re-blocks, the card goes to `triage` with event kind `block_loop_detected`.
  - The CLI `block` also writes the comment `"BLOCKED: <reason>"`.
  - The full reason also lands on the closing run's `task_runs.summary`.
- **Latest block event id**: `SELECT id, payload FROM task_events WHERE task_id=? AND kind='blocked' ORDER BY id DESC LIMIT 1`, the same pattern as `_latest_event` at `:1965-1975`.
  - Caveat: the failure breaker parks cards in `blocked` with **no** `blocked` event, leaving a `gave_up` event instead (`:1937-1962`, `:3104-3110`).
  - To read "currently blocked since", compare against the latest `unblocked` id.
  - `hermes kanban show --json` does **not** expose event ids (it emits only `kind, payload, created_at, run_id`; `kanban.py:493-498`), so the id needs SQL.
- **Review** (`request_review`, `kanban_db.py:3218-3344`):
  - Status becomes `review`, and `assignee` is replaced by the reviewer when one is given.
  - Event `review_requested` payload: `{"summary": <first line, max 400 chars, redacted> | null, "implementer": str|null, "reviewer": str|null, "artifacts"?: [paths]}`.
  - The **full** summary and metadata live on the closing `task_runs` row (`outcome='review_requested'`, `status='review'`, `summary`, `metadata` JSON); `kb.latest_summary()` reads it (`:4104-4112`).
  - When the reviewer worker claims the card it goes `review -> running` with a new run (`claim_review_task`, `:2165`).
  - `reopen-review` emits `review_reopened` with payload `{status, implementer?}` and restores the implementer as assignee (`:3560-3594`).
- **Scheduled**: status `scheduled`, with event `scheduled` and payload `{"reason": <free text>}` (`:3824-3850`). **No wake time is stored.** The reason is free text, also written as comment `"SCHEDULED: ..."`, and nothing auto-wakes the card. Something must call `unblock` (accepted for `scheduled`, `:3516-3557`).
- **Dependencies**: `task_links(parent_id, child_id)`. A child is gated until every parent is `done`/`archived` (`:3456-3463`, `_landing_status_after_parents :3511`).
- **Comments**: `task_comments.author` is `TEXT NOT NULL`, stripped (`add_comment :1630-1645`). An `add_comment` also appends event `commented` with payload `{author, len}`.
- **Other event kinds seen in code**: `completed`, `unblocked` (payload `{status, resume_status}` or null), `archived`, `promoted_manual`, `specified`, `status`, `descendant_invalidated`, `gave_up`, `crashed`, `timed_out`, `spawn_failed`, `reclaimed`, `changes_requested`, `heartbeat`.

## 2. CLI verbs (`hermes_cli/kanban_parser.py`, handlers in `hermes_cli/kanban.py`)

`--board <slug>` is a flag on the `kanban` parser, so it goes **before** the action: `hermes kanban --board ops-board comment ...` (`kanban_parser.py:470`). A non-default slug that doesn't exist exits 1 (`kanban.py:166-176`).

| verb | argv (`kanban_parser.py`) | notes |
|---|---|---|
| `comment` | `comment <task_id> <text...> [--author A] [--max-len N]` (`:280`) | Words are joined by spaces. Author = `--author` or `_profile_author()` (`kanban.py:750-762`). Prints `Comment added to <id>`, rc 0. An unknown id raises ValueError, giving rc 1 with `kanban: unknown task <id>` (`kanban.py:193-196`). `--max-len <1` exits 2. |
| `unblock` | `unblock [--reason R] <task_ids...>` (`:331`) | Prints `Unblocked <id>[: reason]`. A card that is not blocked or scheduled gives rc 1 with `cannot unblock <id> (not blocked/scheduled?)` on stderr (`kanban.py:1020-1032`). **Side effect:** with `--reason`, the `UNBLOCK: <reason>` comment is written **before** the attempt, so it persists even when the unblock fails (`_commented`, `kanban.py:973-979`). Refused inside a worker (`HERMES_KANBAN_TASK` set). |
| `complete` | `complete <task_ids...> [--result R] [--summary S] [--metadata JSON] [--force]` (`:295`) | Allowed from `running\|ready\|blocked\|review` (`kanban_db.py:2664`). **A review card works**: a review approval is exempt from the empty-evidence gate (`:2754`) and records `_REVIEW_APPROVED_NOTE`. Other statuses need `--result` or `--summary` (rc 1 `EmptyCompletionError`). A live claim (reviewer running) needs `--force`. An unfinished parent gives rc 1. `--summary`/`--metadata` combined with several ids exits 2. Output `Completed <id>`, rc 1 if any id fails (`kanban_output.py:57-67`). |
| `reopen-review` | `reopen-review <task_ids...> [--reason R]` (`:346`) | `review` goes to `ready`/`todo`. With a reason, the comment `CHANGES REQUESTED: <reason>` is written **after** success. A card not in review gives rc 1 `cannot reopen <id> (not in review?)` (`kanban.py:1070-1088`). |
| `block` | `block <task_id> [reason...] [--ids ...] [--kind K]` (`:315`) | Only from `running`/`ready`. |
| `schedule` | `schedule <task_id> [reason...] [--ids ...]` (`:326`) | |
| `request-review` | `request-review <task_id> [--summary] [--reviewer] [--metadata] [--force]` (`:335`) | |
| `list` | `list [--mine] [--assignee] [--status S] [--tenant] [--session] [--archived] [--json] [--sort] ...` (`:234`) | The JSON is an array of task dicts with the fields in `kanban_output.py:16-21`. **`block_kind` is not included.** Runs `recompute_ready` first, so it writes. |
| `show` | `show <task_id> [--json]` (`:249`) | JSON keys: `task, latest_summary, parents, children, comments[{author,body,created_at}], events[{kind,payload,created_at,run_id}], runs[...]` (`kanban.py:493-500`). Comments carry no id. |
| `runs`, `stats --json`, `assignees --json`, `boards list --json` | | Read verbs. |

Exit codes: 0 means OK; 1 means an operation failed or a ValueError/RuntimeError/PermissionError was raised (`kanban.py:193-196`); 2 means a usage error, including argparse. `main()` propagates them (`main.py:1625`, `forward_return=True`).

CLI author identity: `_profile_author()` resolves to `profiles.current_profile_name("user")` (`kanban.py:202-205`; `profiles.py:1994-2012`). That is `$HERMES_PROFILE_NAME`, then `$HERMES_PROFILE`, then the name derived from `HERMES_HOME`. Run from the root home it records **`default`**, from `<root>/profiles/<n>` it records `<n>`, and any other path records `custom` (`profiles.py:1977-1991`). Pass `--author` explicitly for a stable label.

## 3. Cron `jobs.json` (`cron/jobs.py`)

- **Location**: per profile, `<profile HERMES_HOME>/cron/jobs.json` (`cron/jobs.py:89-101`). Output goes to `<home>/cron/output/<job_id>/<ts>.md`, the lock file is `<home>/cron/.jobs.lock` (`:259-261`), and the run ledger is `cron/executions.db`.
  - Profile homes are `<root>/profiles/<name>/` (`profiles.py:292-295`, `442-454`). `default` *is* the root.
  - Root on Windows: `%LOCALAPPDATA%\hermes` (`hermes_constants.py:71-78`); on POSIX it is `~/.hermes`.
  - On this machine there is currently no `profiles/` dir and no `cron/jobs.json` (no jobs yet; `cron/` holds only `executions.db`, `output/` and the ticker files).
  - To read another profile's store in-process: `cron.jobs.use_cron_store(home)` (`:196-203`).
- **Top-level shape**: `{"jobs": [...], "updated_at": "<ISO8601 with offset>"}` (`:1560-1570`). The loader also tolerates a bare list or an id-keyed map (`:1404-1430`). Written atomically through a temp file plus rename. The file may carry a BOM; read it with `utf-8-sig`.
- **Job record** (`create_job`, `:1868-1907`):
  - Identity and payload: `id` (`uuid4().hex[:12]`), `name`, `prompt`, `skills[]`, `skill`, `model`, `provider`, `base_url`, `script`, `no_agent`, `monitor_script`, `monitor_url`, `monitor_state`, `context_from`.
  - Schedule: `schedule`, `schedule_display`, `repeat {times: int|null(=forever), completed: int}`.
  - State: `enabled` (bool), `state`, `paused_at`, `paused_reason`, `created_at`, `next_run_at`, `last_run_at`.
  - Outcome: `last_status`, `last_error`, `last_delivery_error`, `last_delivery_unverified`, `last_failure {at, detail}` (sticky across success), `failure_streak` (int).
  - Delivery and environment: `deliver`, `origin`, `enabled_toolsets`, `workdir`.
  - Optional, present only when set: `attach_to_session`, `reasoning_effort`, `failure_deliver`, `interpreter`, `timezone`, `grace_minutes`, `catch_up`, `wrap_response`.
  - Runtime keys added later: `fire_claim`, `run_claim`, `pending_slot`, `canonical_completions[]`, `preflight_alerted`, `last_fire_error`, `manual_run_at`, and others.
- **Schedule kinds** (`parse_schedule`, `:774-866`):
  - `{"kind":"cron","expr":"0 9 * * *","display":...}`
  - `{"kind":"interval","minutes":N,"display":"every Nm"}`
  - `{"kind":"once","run_at":"<ISO with offset>","display":...}`
- **Timestamps**: `created_at`, `next_run_at`, `last_run_at` and `paused_at` are ISO 8601 strings with a UTC offset, written with `hermes_time.now().isoformat()` in the configured Hermes timezone.
- **Enabled / paused**: `is_job_runnable` is `enabled && !(state=="paused" || paused_at)` (`:540-543`). `state` is one of `scheduled | paused | completed | error`, and `effective_job_state` (`:546-559`) is the display rule.
- **`last_status` values**:
  - `ok`, `error`, `delivery_failed` (the agent succeeded but delivery errored; `failure_streak` is untouched) (`:2370-2372`).
  - `cancelled` (`cancellation.py:185-186`), `blocked_config` (`scheduler_bookkeeping.py:92`), and `delivery_queued`, which settles later to `ok` or `delivery_failed` (`scheduler_bookkeeping.py:87`; `delivery_outcome.py:44-50`).
  - `null` until the first run.
  - `failure_streak` is incremented on non-cancelled failures and reset to 0 on success (`:2377-2389`).
- **Deliver**: a comma-separated string of tokens. `"inbox"` (case-insensitive token, `cron/inbox.py:24,33-34`) means "file into the Desktop/Web Inbox". Other tokens: `local`, `origin`, `all`, `bot-chat[:profile]`, `room:<id>`, `platform:chat:thread` (`tools/cronjob_tools.py:1186`). An omitted or `origin` deliver from a Desktop/Web (non Bot Chat) chat defaults to `inbox` (`inbox.py:64-74`). `inbox` is refused for `no_agent` jobs.
- **Inbox session record** (`inbox.file_run`, `inbox.py:99-115`):
  - The cron run's own session (in that profile's `state.db`, `source='cron'`) gets `model_config.cron_inbox = {"job_id", "job_name", "delivered_at": <epoch float seconds>, "preview": <first 280 chars>}` at the compression tip, and is marked unread.
  - `gateway/session_inbox.py` serves the list and mark-read RPCs.
  - Run-session to execution linkage goes through `list_cron_job_runs` (`persistence/sqlite/conversation/_store/portability.py:104-127`).
- **Public plugin API for cron**: the whole module `cron.plugin_api` is published, providing `ensure_named_job(...)` and `delivery_platforms(job_id, home=...)` (`cron/plugin_api.py`). There is no public "list jobs" function, so reading `jobs.json` directly is the read path. `cron.jobs` itself is **not** public.

## 4. Home resolution and plugin constraints

- `hermes_constants.get_hermes_home() -> Path`: context-local override, then `$HERMES_HOME`, then the process or platform default. This is the *active profile* home (`hermes_constants.py:208-215`).
- `hermes_constants.get_default_hermes_root(*, home: str|Path|None = None) -> Path`: the Hermes root. When `HERMES_HOME` (or `home`) is `<root>/profiles/<n>` it unwraps to `<root>`; a path under the native home resolves to the native home; any other custom path is returned as is (`:316-330`, `:113-124`).
- `plugins.plugin_storage.plugin_data_dir(name: str) -> Path`: creates and returns `<get_hermes_home()>/plugin-data/<name>/`. It is **per active profile** and re-resolved on every call. The name must match `^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$`. Raises `FileNotFoundError` if the bound profile was deleted (`plugins/plugin_storage.py:26-34`). `plugin_db(name, filename="data.db")` opens a WAL connection with `check_same_thread=False`.
- **Private-import lint** (catalog rule 9; `hermes_cli/plugin_validate_private_imports.py`):
  - It is a **warning**, never a failure. It flags any import whose top-level package is Hermes-owned unless it is on `hermes_cli/data/plugin_api.json`.
  - A `module` entry allows every non-underscore name; a `module:Name` entry allows one name (`:99-108`).
  - Published entries include `hermes_constants`, `plugins.plugin_storage`, `plugins.plugin_utils`, `cron.plugin_api`, `hermes_yaml:safe_load`, `utils:atomic_json_write`, `utils:read_json_or_empty`, `sqlite_support:*`, `persistence*`, `agent.redact:redact_sensitive_text`, and others.
  - **Not published**: `hermes_cli.kanban_db`, `hermes_cli.kanban_db_connect`, `hermes_cli.profiles`, `cron.jobs`, `hermes_time` (except `deadline_clock`).
  - Importing any of those warns. `from hermes_constants import _expand_hermes_home` also warns because of the underscore.
  - `TYPE_CHECKING` imports are skipped. `importlib.import_module("<literal>")` is checked too.
- **Plugin host runtime**:
  - Python **3.14.9**, in the same venv as Hermes. `fastapi` and `croniter==6.2.4` are core deps (`pyproject.toml:79,150`), and both are present in `installs/<id>/environments/*/venv/Lib/site-packages`.
  - The host runs `sys.executable -P -m <host>` (`plugin_host.py:196`); `-P` keeps the script directory off `sys.path`.
- **How `plugin_api.py` loads**:
  - In-process: `import_user_code(api_path, f"hermes_dashboard_plugin_{name}")`, a bare `spec_from_file_location` (`web_server_dashboard.py:1404`; `plugin_isolation.py:260-279`).
  - Host mode: the same mechanism inside `op_asgi` (`plugin_host_child.py:334-352`).
  - Either way it is a **standalone module, not a package**: relative imports fail and the plugin dir is not on `sys.path`. Sibling files must be loaded with `importlib.util.spec_from_file_location(Path(__file__).with_name("x.py"))`.
  - Assigning `sys.modules["<own name>"]` is fine. Only `sys.modules["<hermes core module>"] = ...` fails "no core override" (`plugin_validate_core_override.py:312-314`).
  - The module must expose `router` (a FastAPI `APIRouter`). It is mounted at `/api/plugins/<name>/`.
  - Manifest: `<plugin>/dashboard/manifest.json` with `"api": "plugin_api.py"`, a relative path inside `dashboard/` (`web_server_dashboard.py:611-641`; example `plugins/kanban/dashboard/manifest.json`). Project-source plugins never get their API mounted.
- **`hermes plugins validate <path> [--json] [--install-deps]`** (`plugins_cmd_catalog.py:887-929`): exits 1 on any failed check; warnings never affect the exit code.
  - **Failing checks**:
    - Manifest: missing `plugin.yaml` (or `plugin.json`); missing `name`, `version` or `description`; a bad `requires_hermes`, `config_schema` or `requires_env` (not UPPER_SNAKE); bad oauth.
    - Loadability: none of `__init__.py`, `desktop/plugin.js`, `plugin.json` or locales present; invalid python deps.
    - Capability probe: an `__init__.py` without `register()`, or a `register()` that raises; registered tools, hooks or middleware not declared in `provides_tools`, `provides_hooks` or `provides_middleware`; a built-in tool name collision.
    - Content: security scan `dangerous`; a core rebind; desktop forbidden patterns; locale errors.
  - **Every warning condition** (`plugin_validate.py`, `plugin_validate_*.py`):
    1. `no __init__.py — capability probe skipped` (`plugin_validate.py:466-471`). **To get zero warnings, ship `__init__.py` with a `register(ctx)`**, even a no-op.
    2. `provides_*` declares names that `register()` did not register (`:505-508`).
    3. OAuth admission warnings (`:200-201`).
    4. Python deps with direct URL requirements (`:687-690`).
    5. Security scan verdict `caution`, meaning any high-severity finding such as a bundled binary, committed `.pyc` or `curl|sh` (`:709-710`).
    6. Private core imports, or private method access on core handles (rule 9).
    7. Desktop review cues (rule 8): `window|globalThis|self .hermesDesktop`, or app-markup selectors `[data-slot|tour|sidebar|testid|tree-*|pane-host|titlebar-cluster` (`plugin_validate_desktop.py:52-57`).
    8. `locales/` files not listed in `provides_locales`, or unknown locale keys.
  - Portable `plugin.json` diagnostics also become warnings.
- **Desktop `plugin.js` static checks** (`plugin_validate_desktop.py:20-48`): applies to the root `plugin.js` and `desktop/**/*.js`, after comments are stripped.
  - **Hard failures**:
    - `eval(` and `new Function(`.
    - Dynamic `import(` of anything except `'@hermes/plugin-sdk[...]'` or `'react[...]'`.
    - Static imports of URL-scheme specifiers.
    - `createElement('script')` or `<script`.
    - `document.querySelector*/getElementBy*` with `[data-slot|tour|sidebar|testid`.
    - `.observe(document.body, {childList|subtree})`.
    - `webview` lookup or creation.
  - **No size limit in this lint.** The security scanner's structural limits (`plugins_install_scan.py:110-112`: 1 MB per file, 10 MB total, 400 files) yield only *medium* findings, which still count as a `safe` verdict, so they produce no warning.
