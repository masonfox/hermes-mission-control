// Gate on `hermes plugins validate` output: proposal DONE MEANS 1 requires zero failures AND zero warnings,
// but the validator exits 0 on warnings. A check line starts with a status glyph: ✓ pass, ✗ fail, ⚠ warn
// (◆ is an informational note such as the isolation mode). Anything but ✓/◆, or a missing
// "Validation passed.", fails the build.
import { readFileSync } from 'node:fs'

const text = readFileSync(process.argv[2] ?? 0, 'utf8')
const lines = text.split(/\r?\n/)
const bad = lines.filter(line => /^\s*(✗|⚠|×|!|✘)/.test(line) || /\bwarn(ing)?s?\b/i.test(line))
const passed = lines.some(line => line.trim() === 'Validation passed.')
if (bad.length || !passed) {
  for (const line of bad) console.error(`validate: ${line.trim()}`)
  if (!passed) console.error('validate: "Validation passed." not found')
  process.exit(1)
}
console.log('validate: zero failures, zero warnings')
