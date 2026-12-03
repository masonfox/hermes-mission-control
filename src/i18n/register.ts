import type { PluginContext } from '@hermes/plugin-sdk'
import { en } from './en.ts'

/** Registers the English bundle with the host's i18n door; returns the disposer. */
export function registerMessages(ctx: Pick<PluginContext, 'i18n'>): () => void {
  return ctx.i18n.register({ en })
}
