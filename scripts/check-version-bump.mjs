// PR gate: every change to main must bump the version. Compares the version in this checkout against the
// base branch and against existing vX.Y.Z tags, and fails with instructions when it is not strictly greater.
//
// Source of truth: plugin.yaml (`version: X.Y.Z`); package.json and dashboard/manifest.json must agree.
// Tag format: vX.Y.Z (plain semver, no prerelease suffix).
//
// Usage: node scripts/check-version-bump.mjs [baseRef]    (default: origin/main, or $BASE_REF)
// Run from the repo root, with the base ref and tags fetched (actions/checkout fetch-depth: 0).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const baseRef = process.argv[2] ?? process.env.BASE_REF ?? 'origin/main'
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/

const parse = text => {
  const m = SEMVER.exec(text.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
const show = v => v.join('.')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const yamlVersion = text => /^version:\s*["']?([^"'\s#]+)["']?\s*$/m.exec(text)?.[1]

const problems = []
const fail = (title, detail) => problems.push(`${title}\n${detail}`)

const headRaw = yamlVersion(readFileSync('plugin.yaml', 'utf8'))
const head = headRaw ? parse(headRaw) : null
if (!head) {
  console.error(`::error file=plugin.yaml::plugin.yaml version "${headRaw ?? '(missing)'}" is not plain semver X.Y.Z`)
  console.error('Set `version: X.Y.Z` in plugin.yaml (no "v" prefix, no prerelease suffix).')
  process.exit(1)
}

for (const [file, read] of [
  ['package.json', () => JSON.parse(readFileSync('package.json', 'utf8')).version],
  ['dashboard/manifest.json', () => JSON.parse(readFileSync('dashboard/manifest.json', 'utf8')).version]
]) {
  const v = read()
  if (v !== headRaw) fail(`${file} says ${v}, plugin.yaml says ${headRaw}.`, `Set "version" in ${file} to ${headRaw}.`)
}

let baseRaw
try {
  baseRaw = yamlVersion(git('show', `${baseRef}:plugin.yaml`))
} catch (e) {
  console.error(`::error::Cannot read plugin.yaml from ${baseRef}: ${String(e.stderr ?? e).trim()}`)
  console.error('The check needs the base branch fetched (actions/checkout with fetch-depth: 0).')
  process.exit(1)
}
const base = baseRaw ? parse(baseRaw) : null
if (!base) {
  console.error(`::error::Base version "${baseRaw}" on ${baseRef} is not plain semver; fix it on main first.`)
  process.exit(1)
}

const suggest = `${base[0]}.${base[1]}.${base[2] + 1}`
const fixHint =
  `Bump \`version\` to a number greater than ${show(base)} (for example ${suggest}) in all three files:\n` +
  '  - plugin.yaml            (version: X.Y.Z)\n' +
  '  - package.json           ("version": "X.Y.Z")\n' +
  '  - dashboard/manifest.json ("version": "X.Y.Z")\n' +
  'package-lock.json also carries the version; `npm version X.Y.Z --no-git-tag-version` updates it with package.json.'

const cmp = compare(head, base)
if (cmp === 0) fail(`Version not bumped: this PR is still at ${show(head)}, the same as ${baseRef}.`, fixHint)
else if (cmp < 0)
  fail(`Version went backwards: this PR has ${show(head)} but ${baseRef} is already at ${show(base)}.`, fixHint)

const tags = git('tag', '--list', 'v*')
  .split('\n')
  .map(t => t.trim())
  .filter(Boolean)
  .map(t => ({ tag: t, ver: parse(t.slice(1)) }))
  .filter(t => t.ver)
if (tags.some(t => compare(t.ver, head) === 0)) {
  fail(`Tag v${show(head)} already exists, so ${show(head)} has already been released.`, fixHint)
} else {
  const highest = tags.reduce((a, t) => (!a || compare(t.ver, a.ver) > 0 ? t : a), null)
  if (highest && compare(head, highest.ver) < 0) {
    fail(`Version ${show(head)} is lower than the existing tag ${highest.tag}.`, fixHint)
  }
}

if (problems.length) {
  for (const p of problems) {
    const [title, ...rest] = p.split('\n')
    console.error(`::error file=plugin.yaml::${title}`)
    console.error(`${title}\n${rest.join('\n')}\n`)
  }
  process.exit(1)
}
console.log(
  `version OK: ${show(head)} > ${show(base)} (${baseRef})${tags.length ? `, no clash with ${tags.length} tag(s)` : ''}`
)
