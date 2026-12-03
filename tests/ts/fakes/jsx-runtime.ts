// The fake `react/jsx-runtime` for node tests (see react.ts).
import type { El } from './react.ts'
import { Fragment } from './react.ts'

export { Fragment }

export function jsx(type: unknown, props: Record<string, unknown>, key?: unknown): El {
  return { type, props, key: key ?? null }
}

export const jsxs = jsx
