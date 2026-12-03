// Regenerates scripts/harness/vendor/: React 19.1.1 (production) as browser ES modules for the harness import map,
// so the harness and the visual checks need no CDN and no network. The output is committed; React is deliberately
// not a devDependency of this package (a react dependency switches on Biome's React rules for src/).
//
// To regenerate (needs network once):
//   npm install --no-save --ignore-scripts react@19.1.1 react-dom@19.1.1
//   node scripts/harness/build-vendor.mjs
//   npm ci   # puts node_modules back to the lockfile

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const OUT = join(HERE, 'vendor')
const VERSION = '19.1.1'
const ENTRIES = { react: 'react', 'jsx-runtime': 'react/jsx-runtime', 'react-dom-client': 'react-dom/client' }

const require = createRequire(join(ROOT, 'package.json'))
for (const pkg of ['react', 'react-dom']) {
  const v = require(`${pkg}/package.json`).version
  if (v !== VERSION) throw new Error(`${pkg} ${v} is installed; install ${pkg}@${VERSION} (see the header)`)
}

/** An ES entry re-exporting the CommonJS module's names, so `import { useState } from 'react'` works. */
function entrySource(specifier) {
  const names = Object.keys(require(specifier)).filter(n => n !== 'default' && /^[A-Za-z_$][\w$]*$/.test(n))
  return `import M from '${specifier}'\nexport default M\nexport const { ${names.join(', ')} } = M\n`
}

const result = await build({
  entryPoints: Object.keys(ENTRIES).map(n => ({ in: `vendor:${n}`, out: n })),
  bundle: true,
  format: 'esm',
  splitting: true, // shared chunks: a single React instance across the three entry points
  platform: 'browser',
  minify: true,
  legalComments: 'eof',
  write: false,
  outdir: OUT,
  chunkNames: 'shared-[hash]',
  define: { 'process.env.NODE_ENV': '"production"' },
  absWorkingDir: ROOT,
  logLevel: 'error',
  plugins: [
    {
      name: 'vendor-entries',
      setup(b) {
        b.onResolve({ filter: /^vendor:/ }, a => ({ path: a.path.slice(7), namespace: 'vendor' }))
        b.onLoad({ filter: /.*/, namespace: 'vendor' }, a => ({
          contents: entrySource(ENTRIES[a.path]),
          resolveDir: ROOT,
          loader: 'js'
        }))
      }
    }
  ]
})

// The nested Biome config keeps the generated bundles out of `biome ci .`; carry it across the wipe.
const BIOME = join(OUT, 'biome.json')
const biomeConfig = readFileSync(BIOME, 'utf8')
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
writeFileSync(BIOME, biomeConfig)
const banner = `/* react@${VERSION} + react-dom@${VERSION} (MIT, Meta Platforms, Inc. and affiliates), production build, bundled by scripts/harness/build-vendor.mjs for the harness only. */\n`
for (const f of result.outputFiles) {
  writeFileSync(join(OUT, basename(f.path)), banner + f.text)
  console.log(`build-vendor: wrote ${join(OUT, basename(f.path))}`)
}
