// Phone sheet navigation (mission-control-page "Phone sheets"): which row the sheet shows, how Previous / Next step
// through the list, and where the sheet goes after an action. Pure, so the open / step / advance rules are testable.

export type SheetKind = 'needs-you' | 'bot'

/** What the sheet was opened on: the row key, and its position then (kept so a vanished row hands over to its neighbour). */
export interface SheetAt {
  kind: SheetKind
  key: string
  index: number
}

/**
 * The row the sheet shows now. While `at.key` is in the list that is the row itself (at its current position). When
 * it has left the list (acted on, snoozed, resolved elsewhere) the next row takes its place, the last row when it
 * was last; an empty list closes the sheet (null).
 */
export function resolveSheet(keys: readonly string[], at: SheetAt | null): { key: string; index: number } | null {
  if (at === null || keys.length === 0) return null
  const i = keys.indexOf(at.key)
  if (i >= 0) return { key: at.key, index: i }
  const j = Math.min(Math.max(at.index, 0), keys.length - 1)
  return { key: keys[j] as string, index: j }
}

/** Previous (-1) / Next (+1) with wrap-around; a single row stays put. */
export function stepSheet(keys: readonly string[], index: number, delta: -1 | 1): string | null {
  if (keys.length === 0) return null
  return keys[(index + delta + keys.length) % keys.length] as string
}

/**
 * After an action on `key` has been sent: the next row that is not itself sending (searching forward, then back to
 * the start), or null when nothing else is left (the sheet closes). The row just acted on stays listed until the
 * board re-reads, so it is skipped explicitly.
 */
export function advanceAfterSend(
  keys: readonly string[],
  key: string,
  isSending: (key: string) => boolean
): string | null {
  const at = keys.indexOf(key)
  if (at < 0) return keys.find(k => !isSending(k)) ?? null
  for (let n = 1; n < keys.length; n++) {
    const k = keys[(at + n) % keys.length] as string
    if (k !== key && !isSending(k)) return k
  }
  return null
}
