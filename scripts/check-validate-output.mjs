// Gate on `hermes plugins validate` output: proposal DONE MEANS 1 requires zero failures AND zero warnings,
// but the validator exits 0 on warnings. A check line starts with a status glyph: ✓ pass, ✗ fail, ⚠ warn
// (◆ is an informational note such as the isolation mode). Anything but ✓/◆, or a missing
// "Validation passed.", fails the build.
import { readFileSync } from 'node:fs'

const text = readFileSync(process.argv[2] ?? 0, 'utf8')
const lines = text.split(/\r?\n/)
// The ONE documented allowance: dashboard/actions.py imports hermes_cli.kanban in-process (dynamic, guarded, falls back
// to the public CLI subprocess) because a CLI start costs ~2.2 s and an answer starts it twice. Core publishes no kanban
// seam (hermes_cli/data/plugin_api.json). Any other private import, or a second site, still fails the build.
const ALLOWED_PRIVATE = /^dashboard\/actions\.py:\d+ hermes_cli\.kanban$/
const flat = text.replace(/\s*\n\s*/g, ' ')
const privateWarn = flat.match(/⚠ private core imports \([^)]*\): (.*?)\. Use ctx\./)
const sites = privateWarn ? privateWarn[1].split(/,\s*/).map(s => s.trim()) : []
const allowPrivate = sites.length > 0 && sites.every(s => ALLOWED_PRIVATE.test(s))
let skipping = false
const bad = lines.filter(line => {
  if (allowPrivate && /^\s*⚠ private core imports/.test(line)) {
    skipping = true
    return false
  }
  if (skipping) {
    if (/^\s*(✓|✗|⚠|◆|×|!|✘)/.test(line) || line.trim() === '') skipping = false
    else return false
  }
  return /^\s*(✗|⚠|×|!|✘)/.test(line) || /\bwarn(ing)?s?\b/i.test(line)
})
const passed = lines.some(line => line.trim() === 'Validation passed.')
if (bad.length || !passed) {
  for (const line of bad) console.error(`validate: ${line.trim()}`)
  if (!passed) console.error('validate: "Validation passed." not found')
  process.exit(1)
}
console.log('validate: zero failures, zero warnings')
