// Mounts the real page with the fake runtime and a scriptable card-write backend, plus finders for the rendered
// tree. Not a test file itself.
import assert from 'node:assert/strict'
import type { HostNode } from './fakes/react.ts'
import { readJson } from './helpers.ts'
import { runPlugin } from './plugin-run.ts'

export type CardWrite = (path: string, body: unknown) => Promise<unknown>

export interface PageOptions {
  /** Edits the shared sample summary before it is served. */
  summary?: (s: { kanban: { cards: Record<string, unknown>[] } }) => void
  /** Edits the shared sample saved state before it is served. */
  state?: (s: { state: { snoozes: unknown[] } }) => void
  /** Answers card writes (default: `{ ok: true, card: { id, status: 'ready' } }`). */
  write?: CardWrite
  /** Render at phone width (the host viewport reports narrow). */
  narrow?: boolean
  /** Called when a summary read starts, after `summary` built its board (the board as of the read's start); the
   * read answers once the returned promise settles (undefined: at once). */
  summaryGate?: () => Promise<void> | undefined
}

export function click(n: HostNode | undefined): void {
  assert.ok(n !== undefined, 'no such element')
  ;(n.props.onClick as (e?: unknown) => void)({ stopPropagation: () => undefined, currentTarget: n.dom })
}

export async function mountPage(opts: PageOptions = {}) {
  const run = await runPlugin({
    narrow: opts.narrow === true,
    requestProfile: async (_r, method) =>
      method === 'inbox.list' ? { items: [] } : method === 'session.active_list' ? { sessions: [] } : {},
    rest: async (path, o) => {
      if (path.startsWith('/cards/')) {
        if (opts.write !== undefined) return opts.write(path, o?.body)
        return { ok: true, card: { id: path.split('/')[2], status: 'ready' } }
      }
      if (path === '/summary') {
        // The board as of the read's start (a slow read carries what the backend had when it began).
        const s = readJson('tests/fixtures/summary.sample.json') as { kanban: { cards: Record<string, unknown>[] } }
        opts.summary?.(s)
        await opts.summaryGate?.()
        return s
      }
      const st = readJson('tests/fixtures/state.sample.json') as { state: { snoozes: unknown[] } }
      opts.state?.(st)
      return st
    }
  })
  const root = run.mountPage()
  await run.flush()
  const nodes = () => run.R.allNodes(root.tree())
  const text = (n: HostNode) => run.R.textOf(n)
  const buttons = (label: string) => nodes().filter(n => n.type === 'Button' && text(n) === label)
  const button = (label: string) => buttons(label)[0] as HostNode
  /** The row head (role=button) whose text names the card id. */
  const head = (cardId: string) =>
    nodes().find(n => n.props.role === 'button' && text(n).includes(cardId)) as HostNode | undefined
  /** The whole row (data-mc-row) holding the card id. */
  const row = (cardId: string) =>
    nodes().filter(n => n.props['data-mc-row'] !== undefined && text(n).includes(cardId))[0] as HostNode | undefined
  const within = (n: HostNode | undefined) => (n === undefined ? [] : run.R.allNodes([n]))
  const box = () => nodes().find(n => n.type === 'Textarea') as HostNode | undefined
  const type = (value: string) => {
    const b = box()
    assert.ok(b !== undefined, 'no reply box')
    ;(b.props.onChange as (e: unknown) => void)({ target: { value } })
  }
  const cardWrites = () => run.calls.filter(c => c.kind === 'rest' && c.name.startsWith('POST /cards/'))
  const summaryReads = () => run.calls.filter(c => c.name === 'GET /summary').length
  const expand = (cardId: string) => click(head(cardId))
  /** The open phone sheet (data-mc-sheet), or undefined. */
  const sheet = () => nodes().find(n => n.props['data-mc-sheet'] !== undefined)
  return {
    sheet,
    run,
    root,
    nodes,
    text,
    button,
    buttons,
    head,
    row,
    within,
    box,
    type,
    cardWrites,
    summaryReads,
    expand
  }
}
