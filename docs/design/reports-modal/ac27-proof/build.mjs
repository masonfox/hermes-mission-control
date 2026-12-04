import { build } from 'esbuild'
import { symlinkSync, existsSync } from 'node:fs'
if (!existsSync('hermes-src')) symlinkSync(process.env.HOME + '/.hermes/hermes-agent/apps/desktop/src', 'hermes-src')
await build({
  entryPoints: ['app.tsx'], bundle: true, outfile: 'out/app.js', format: 'esm', jsx: 'automatic', platform: 'browser',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: {
    '@/components/pane-shell/tree/store': './stubs/tree-store.ts',
    '@/contrib/registry': './stubs/registry.ts'
  },
  nodePaths: [process.cwd() + '/node_modules'], external: [], logLevel: 'info'
})
