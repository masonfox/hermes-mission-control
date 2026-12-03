// CI guard for the committed desktop bundle (design.md, convention 4 and R7):
//  1. desktop/plugin.js must equal a fresh build of src/ (the catalog pins a commit and installs never build);
//  2. the bundle imports only the three specifiers a disk plugin may resolve;
//  3. the bundle stays small (the loader has a 10 s module-evaluation deadline).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const MAX_BYTES = 200 * 1024
const ALLOWED = new Set(['@hermes/plugin-sdk', 'react', 'react/jsx-runtime'])

const committed = readFileSync('desktop/plugin.js', 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mc-bundle-'))
const fresh = join(dir, 'plugin.js')
const esbuild = join('node_modules', 'esbuild', 'bin', 'esbuild')
try {
  execFileSync(
    process.execPath,
    [
      esbuild,
      'src/plugin.tsx',
      '--bundle',
      '--format=esm',
      '--platform=browser',
      '--jsx=automatic',
      '--minify',
      '--legal-comments=none',
      '--external:@hermes/plugin-sdk',
      '--external:react',
      '--external:react/jsx-runtime',
      `--outfile=${fresh}`
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] }
  )
  const built = readFileSync(fresh, 'utf8')
  const failures = []
  if (built !== committed)
    failures.push('desktop/plugin.js differs from a fresh build: run `npm run build` and commit it')
  const specifiers = [...committed.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)].map(m => m[1])
  const bad = specifiers.filter(s => !ALLOWED.has(s))
  if (bad.length) failures.push(`bundle imports disallowed specifiers: ${[...new Set(bad)].join(', ')}`)
  if (/\bimport\s*\(/.test(committed)) failures.push('bundle contains a dynamic import()')
  if (/\beval\s*\(|new Function\s*\(/.test(committed)) failures.push('bundle contains eval/new Function')
  if (/hermesDesktop/.test(committed)) failures.push('bundle reaches window.hermesDesktop (raw bridge)')
  const size = Buffer.byteLength(committed)
  if (size > MAX_BYTES) failures.push(`bundle is ${size} bytes (limit ${MAX_BYTES})`)
  if (failures.length) {
    for (const f of failures) console.error(`check-bundle: ${f}`)
    process.exit(1)
  }
  console.log(
    `check-bundle: ok (${size} bytes, fresh build identical, imports: ${[...new Set(specifiers)].join(', ')})`
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
