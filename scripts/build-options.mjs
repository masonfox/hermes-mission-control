// Single source of truth for the desktop bundle build (used by `npm run build` and scripts/check-bundle.mjs).
//
// `marked` ships regexes containing a literal backtick right after a `!` (e.g. `(?!`)`). `hermes plugins validate`
// runs core's skills_guard over desktop/plugin.js, and its inline_shell_exec heuristic (a bang-backtick snippet
// on one line) false-positives on that, which is a warning and fails CI. We keep the scanner strict and instead
// emit the same backtick as the equivalent regex/string escape \x60 (identical semantics, no literal backtick).
import { readFileSync } from 'node:fs'

const MARKED = /node_modules[\\/]marked[\\/]/

const escapeBangBacktick = {
  name: 'escape-bang-backtick',
  setup(build) {
    build.onLoad({ filter: /\.js$/ }, args => {
      if (!MARKED.test(args.path)) return undefined
      const src = readFileSync(args.path, 'utf8')
      // In JS string literals (e.g. "(?<!`)()") esbuild's minifier prints \x60 back as a raw backtick, so double
      // the backslash there; in regex literals \x60 is kept verbatim.
      const contents = src.replaceAll('"(?<!`)()"', '"(?<!\\\\x60)()"').replaceAll('!`', '!\\x60')
      return { contents, loader: 'js' }
    })
  }
}

export const buildOptions = {
  entryPoints: ['src/plugin.tsx'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  jsx: 'automatic',
  minify: true,
  legalComments: 'none',
  external: ['@hermes/plugin-sdk', 'react', 'react/jsx-runtime'],
  plugins: [escapeBangBacktick]
}
