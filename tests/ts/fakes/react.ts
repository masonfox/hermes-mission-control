// A tiny synchronous React stand-in for node tests (no react / react-dom dependency): enough of the hooks API to
// mount the plugin's real page and drive its effects. The whole tree re-renders from the root on every state change;
// hook state is kept per component path. Host elements (strings, and the fake SDK's components) become plain nodes
// that tests can search for props (onClick, value...). Not a test file itself; bundled in by tests/ts/plugin-run.ts.

export interface El {
  type: unknown
  props: Record<string, unknown>
  key: unknown
}

export interface HostNode {
  type: string
  props: Record<string, unknown>
  children: HostNode[]
  /** The object handed to `ref` (focus/scrollIntoView are no-ops; addEventListener is a real EventTarget). */
  dom: FakeDom
}

export class FakeDom extends EventTarget {
  constructor(readonly tag: string) {
    super()
  }
  focus(): void {}
  scrollIntoView(): void {}
}

export const Fragment = Symbol.for('fake.fragment')

interface Ctx<T> {
  $$context: true
  defaultValue: T
  Provider: (props: { value: T; children?: unknown }) => unknown
}

export function createContext<T>(defaultValue: T): Ctx<T> {
  const ctx: Ctx<T> = {
    $$context: true,
    defaultValue,
    Provider: (props: { value: T; children?: unknown }) => props.children
  }
  ;(ctx.Provider as unknown as { $$provider: Ctx<T> }).$$provider = ctx
  return ctx
}

export function createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): El {
  const p: Record<string, unknown> = { ...(props ?? {}) }
  if (children.length > 0) p.children = children.length === 1 ? children[0] : children
  return { type, props: p, key: props?.key ?? null }
}

// ── Hooks ──

interface Fiber {
  hooks: unknown[]
  cleanups: Map<number, () => void>
  domByPath: Map<string, FakeDom>
}

interface Effect {
  fiber: Fiber
  index: number
  run: () => undefined | (() => void)
}

let current: { fiber: Fiber; index: number; ctx: Map<unknown, unknown> } | null = null
let pendingEffects: Effect[] = []
let root: Root | null = null

function hook(): { fiber: Fiber; index: number } {
  if (current === null) throw new Error('hook called outside render')
  return { fiber: current.fiber, index: current.index++ }
}

function depsChanged(prev: unknown[] | undefined, next: unknown[] | undefined): boolean {
  if (prev === undefined || next === undefined) return true
  return prev.length !== next.length || prev.some((v, i) => !Object.is(v, next[i]))
}

export function useState<T>(init: T | (() => T)): [T, (v: T | ((old: T) => T)) => void] {
  const { fiber, index } = hook()
  if (fiber.hooks.length <= index) {
    const value = typeof init === 'function' ? (init as () => T)() : init
    const set = (v: T | ((old: T) => T)) => {
      const slot = fiber.hooks[index] as [T, unknown]
      const next = typeof v === 'function' ? (v as (old: T) => T)(slot[0]) : v
      if (Object.is(next, slot[0])) return
      slot[0] = next
      root?.schedule()
    }
    fiber.hooks[index] = [value, set]
  }
  return fiber.hooks[index] as [T, (v: T | ((old: T) => T)) => void]
}

export function useRef<T>(init: T): { current: T } {
  const { fiber, index } = hook()
  if (fiber.hooks.length <= index) fiber.hooks[index] = { current: init }
  return fiber.hooks[index] as { current: T }
}

export function useMemo<T>(fn: () => T, deps: unknown[]): T {
  const { fiber, index } = hook()
  const slot = fiber.hooks[index] as { value: T; deps: unknown[] } | undefined
  if (slot === undefined || depsChanged(slot.deps, deps)) {
    fiber.hooks[index] = { value: fn(), deps }
  }
  return (fiber.hooks[index] as { value: T }).value
}

export function useCallback<T>(fn: T, deps: unknown[]): T {
  return useMemo(() => fn, deps)
}

export function useEffect(fn: () => undefined | (() => void), deps?: unknown[]): void {
  const { fiber, index } = hook()
  const slot = fiber.hooks[index] as { deps: unknown[] | undefined } | undefined
  if (slot === undefined || depsChanged(slot.deps, deps)) {
    fiber.hooks[index] = { deps }
    pendingEffects.push({ fiber, index, run: fn })
  }
}

export function useContext<T>(ctx: Ctx<T>): T {
  if (current === null) throw new Error('hook called outside render')
  return current.ctx.has(ctx) ? (current.ctx.get(ctx) as T) : ctx.defaultValue
}

// ── Rendering ──

export interface Root {
  /** The host tree of the last render. */
  tree: () => HostNode[]
  schedule: () => void
  unmount: () => void
}

function unmountFiber(f: Fiber): void {
  for (const c of f.cleanups.values()) c()
  f.cleanups.clear()
}

export function mount(element: unknown): Root {
  const fibers = new Map<string, Fiber>()
  let out: HostNode[] = []
  let rendering = false
  let dirty = false

  const fiberAt = (path: string): Fiber => {
    let f = fibers.get(path)
    if (f === undefined) {
      f = { hooks: [], cleanups: new Map(), domByPath: new Map() }
      fibers.set(path, f)
    }
    return f
  }

  function walk(node: unknown, path: string, ctx: Map<unknown, unknown>, seen: Set<string>, into: HostNode[]): void {
    if (node === null || node === undefined || typeof node === 'boolean') return
    if (typeof node === 'string' || typeof node === 'number') {
      into.push({ type: '#text', props: { text: String(node) }, children: [], dom: new FakeDom('#text') })
      return
    }
    if (Array.isArray(node)) {
      node.forEach((n, i) => {
        const k = (n as El | null)?.key
        walk(n, `${path}[${k ?? i}]`, ctx, seen, into)
      })
      return
    }
    const el = node as El
    const type = el.type
    if (type === Fragment) {
      walk(el.props.children, `${path}/frag`, ctx, seen, into)
      return
    }
    if (typeof type === 'function') {
      const provided = (type as { $$provider?: Ctx<unknown> }).$$provider
      if (provided !== undefined) {
        const next = new Map(ctx)
        next.set(provided, el.props.value)
        walk(el.props.children, `${path}/P`, next, seen, into)
        return
      }
      const id = `${path}/${(type as { name?: string }).name ?? 'C'}`
      seen.add(id)
      const fiber = fiberAt(id)
      const prev = current
      current = { fiber, index: 0, ctx }
      let child: unknown
      try {
        child = (type as (p: unknown) => unknown)(el.props)
      } finally {
        current = prev
      }
      walk(child, id, ctx, seen, into)
      return
    }
    const tag = String(type)
    const id = `${path}/<${tag}>`
    seen.add(id)
    const fiber = fiberAt(id)
    let dom = fiber.domByPath.get(id)
    if (dom === undefined) {
      dom = new FakeDom(tag)
      fiber.domByPath.set(id, dom)
    }
    const host: HostNode = { type: tag, props: el.props, children: [], dom }
    into.push(host)
    const ref = el.props.ref
    if (typeof ref === 'function') ref(dom)
    else if (ref !== null && typeof ref === 'object' && 'current' in ref) (ref as { current: unknown }).current = dom
    walk(el.props.children, id, ctx, seen, host.children)
  }

  function render(): void {
    if (rendering) {
      dirty = true
      return
    }
    rendering = true
    try {
      let rounds = 0
      do {
        dirty = false
        if (++rounds > 50) throw new Error('render loop')
        const seen = new Set<string>()
        const next: HostNode[] = []
        walk(element, 'root', new Map(), seen, next)
        out = next
        for (const [id, f] of fibers) {
          if (!seen.has(id)) {
            unmountFiber(f)
            fibers.delete(id)
          }
        }
        const effects = pendingEffects
        pendingEffects = []
        for (const e of effects) {
          e.fiber.cleanups.get(e.index)?.()
          e.fiber.cleanups.delete(e.index)
          const c = e.run()
          if (typeof c === 'function') e.fiber.cleanups.set(e.index, c)
        }
      } while (dirty)
    } finally {
      rendering = false
    }
  }

  const r: Root = {
    tree: () => out,
    schedule: render,
    unmount: () => {
      for (const f of fibers.values()) unmountFiber(f)
      fibers.clear()
      out = []
      if (root === r) root = null
    }
  }
  root = r
  render()
  return r
}

/** Every host node in the tree, depth first. */
export function allNodes(nodes: HostNode[]): HostNode[] {
  return nodes.flatMap(n => [n, ...allNodes(n.children)])
}

/** The concatenated text under a node. */
export function textOf(n: HostNode): string {
  if (n.type === '#text') return String(n.props.text)
  return n.children.map(textOf).join('')
}

export default { createElement, createContext, useState, useRef, useMemo, useCallback, useEffect, useContext, Fragment }
