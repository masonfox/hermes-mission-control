// A tiny translator with the host's `t(key, ...args)` semantics (dotted keys into a nested bundle; function values
// are called with the arguments). Core functions take a `t` so components pass `usePluginI18n(PLUGIN_ID)` and tests
// use the English bundle.
import { en } from '../i18n/en.ts'

export type Translate = (key: string, ...args: unknown[]) => string

type Node = { [key: string]: unknown }

export function lookup(bundle: Node, key: string): unknown {
  let cur: unknown = bundle
  for (const part of key.split('.')) {
    if (typeof cur !== 'object' || cur === null) return undefined
    cur = (cur as Node)[part]
  }
  return cur
}

/** Missing keys render as the key itself, like the host. */
export function createTranslator(bundle: Node): Translate {
  return (key, ...args) => {
    const v = lookup(bundle, key)
    if (typeof v === 'string') return v
    if (typeof v === 'function') return String((v as (...a: unknown[]) => unknown)(...args))
    return key
  }
}

export const enT: Translate = createTranslator(en)
