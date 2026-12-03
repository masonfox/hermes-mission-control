# kanban.db read-only open: probe (2026-12-03)

Probe script: a WAL-mode database is created and closed cleanly, its `-wal`/`-shm` files are removed (the
idle state after a checkpoint and last close), and three openings are tried. Run on the Mac mini
(Python 3, SQLite 3.54.0, darwin) over `ssh mac` in `/tmp` only (no `~/.hermes` access), and on the
Windows dev PC (SQLite 3.53.1).

macOS (the production host):

| State | `file:...?mode=ro` | `?immutable=1` | plain connect + `PRAGMA query_only=1` |
|---|---|---|---|
| idle, writable file and directory | **ERROR unable to open database file** | ok | ok (creates `-wal`/`-shm`) |
| idle, 0444 file, writable directory | **ERROR unable to open database file** | ok | ok (creates `-wal`/`-shm`) |
| idle, 0444 file, 0555 directory | **ERROR unable to open database file** | ok | ERROR attempt to write a readonly database |

Windows: `mode=ro` succeeds in the idle state (SQLite on Windows uses heap memory for the read-only
WAL index when it cannot open `-shm`), so the failure is platform-dependent.

Conclusion (implemented in `dashboard/kanban_read.py`, specified in `mission-control-data-access`):
1. try `mode=ro`;
2. on "unable to open database file", connect normally and set `PRAGMA query_only=1` (SQLite then
   refuses every write statement; the connection may create the `-wal`/`-shm` side files, as every
   normal reader does, but never changes the main database file);
3. if that also fails (read-only directory), open with `immutable=1`, but only when no `-wal` file
   exists (then every committed row is in the main file and nothing can be missed);
4. otherwise report the kanban source as unavailable (a labeled gap, never fabricated counts).
