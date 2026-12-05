// In flight ordering and the quiet idle line (in-flight-rollup "Rows ordered by urgency", "Healthy idle bots collapse").
import type { BotBoard } from './types.ts'

/** 0 waiting on you, 1 running, 2 ready / scheduled / a quiet failure to look at, 3 idle (or unreadable). */
export type BotUrgency = 0 | 1 | 2 | 3

export interface BotFacts {
  board: BotBoard | undefined
  waitingOnYou: number
  /** Quiet failure notes on the bot's jobs. */
  notes: number
  /** The bot's gateway could not be read. */
  unavailable: boolean
}

export function botUrgency(f: BotFacts): BotUrgency {
  if (f.waitingOnYou > 0) return 0
  if ((f.board?.running ?? 0) > 0) return 1
  if ((f.board?.ready ?? 0) > 0 || (f.board?.scheduled ?? 0) > 0 || f.notes > 0) return 2
  return 3
}

/**
 * A healthy idle bot: nothing waiting, running, ready or scheduled, no job to show, no failure note and a readable
 * gateway. It collapses to one quiet line instead of a full row; anything unusual keeps its row.
 */
export function isQuietIdle(f: BotFacts & { jobs: number }): boolean {
  return botUrgency(f) === 3 && !f.unavailable && f.jobs === 0
}

/** Stable sort by urgency: bots of the same urgency keep their incoming (BOT_ORDER) order. */
export function byUrgency<T extends { urgency: BotUrgency }>(rows: readonly T[]): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.urgency - b.r.urgency || a.i - b.i)
    .map(x => x.r)
}
