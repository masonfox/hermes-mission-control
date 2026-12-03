// Optimistic local application of one PUT /state operation (the page shows the result at once and rolls back if the
// write fails). Mirrors the backend's semantics closely enough for display; the server response replaces it.
import type { StateFile } from '../core/types.ts'
import type { StateOp } from './actions.ts'

export function applyStateOp(s: StateFile, op: StateOp): StateFile {
  switch (op.op) {
    case 'snooze':
      return { ...s, snoozes: [...s.snoozes.filter(x => x.key !== op.key), { key: op.key, until: op.until }] }
    case 'unsnooze':
      return { ...s, snoozes: s.snoozes.filter(x => x.key !== op.key) }
    case 'archive':
      return s.archived.includes(op.key) ? s : { ...s, archived: [...s.archived, op.key] }
    case 'unarchive':
      return { ...s, archived: s.archived.filter(k => k !== op.key) }
    case 'set_last_visit':
      return { ...s, last_visit_at: op.at }
  }
}

/** Archive a report only after the native Inbox has marked it read, so the app never hides a report the Inbox
 * still shows unread. When marking read fails nothing is archived and `onReadFailed` surfaces it; an archive
 * failure is surfaced by `archive` itself. Resolves true when both writes succeeded. */
export async function archiveReadFirst(
  markRead: () => Promise<unknown>,
  archive: () => Promise<boolean>,
  onReadFailed: () => void
): Promise<boolean> {
  try {
    await markRead()
  } catch {
    onReadFailed()
    return false
  }
  return archive()
}
