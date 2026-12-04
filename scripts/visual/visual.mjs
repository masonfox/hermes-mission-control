// `npm run visual`: the whole visual check (design D7), offline.
//   1. render-frames.mjs, only when docs/visual-checks/design/frame-{1,3,5}.png are missing, or with --frames
//      (`npm run visual -- --frames`) to re-render them from the PDF;
//   2. capture.mjs: harness screenshots, the side-by-side images and the 390 px mobile sections (`--before` also
//      writes the mobile "before" pair from the base bundle; `--base <rev>` picks the base, default efbbdb0);
//   3. desktop-diff.mjs: base bundle vs working bundle on five desktop shots, zero tolerance (exits non-zero on any
//      differing pixel, with red-overlay PNGs in docs/visual-checks/desktop-diff/);
//   4. contrast.mjs: the reply-field contrast table (exits non-zero below the thresholds).
// Exits non-zero when any step fails; later steps still run so one run shows everything.

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from './browser.mjs'

const frames = [1, 3, 5].map(n => join(ROOT, 'docs', 'visual-checks', 'design', `frame-${n}.png`))
const steps = []
if (process.argv.includes('--frames') || frames.some(f => !existsSync(f))) steps.push('render-frames.mjs')
steps.push('capture.mjs', 'desktop-diff.mjs', 'contrast.mjs', 'long-rec.mjs')

// --before and --base <rev> go to the steps that render the base bundle (capture.mjs, desktop-diff.mjs).
const passThrough = process.argv.slice(2).filter(a => a !== '--frames')

const failed = []
for (const step of steps) {
  console.log(`\n── visual: ${step}`)
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'visual', step), ...passThrough], {
    cwd: ROOT,
    stdio: 'inherit'
  })
  if (r.status !== 0) failed.push(step)
}
if (failed.length > 0) {
  console.error(`\nvisual: failed: ${failed.join(', ')}`)
  process.exit(1)
}
console.log('\nvisual: ok')
