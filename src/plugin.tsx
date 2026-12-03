import type { HermesPlugin } from '@hermes/plugin-sdk'
import { PLUGIN_ID } from './core/ids.ts'

const plugin: HermesPlugin = {
  id: PLUGIN_ID,
  name: 'Mission Control',
  defaultEnabled: false,
  register() {}
}

export default plugin
