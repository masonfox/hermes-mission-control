import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const script = resolve('scripts/check-version-bump.mjs')

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe', encoding: 'utf8' })

function writeVersion(dir: string, v: string) {
  writeFileSync(join(dir, 'plugin.yaml'), `name: x\nversion: ${v}\ndescription: y\n`)
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: v }))
  writeFileSync(join(dir, 'dashboard/manifest.json'), JSON.stringify({ version: v }))
}

// A repo whose `main` is at baseVersion and whose working tree is the "PR branch" at prVersion.
function scenario(baseVersion: string, prVersion: string, tags: string[] = []) {
  const dir = mkdtempSync(join(tmpdir(), 'vbump-'))
  mkdirSync(join(dir, 'dashboard'))
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 't@t')
  git(dir, 'config', 'user.name', 't')
  writeVersion(dir, baseVersion)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'base')
  for (const t of tags) git(dir, 'tag', t)
  writeVersion(dir, prVersion)
  const run = spawnSync('node', [script, 'main'], { cwd: dir, encoding: 'utf8' })
  rmSync(dir, { recursive: true, force: true })
  return { code: run.status, out: `${run.stdout}${run.stderr}` }
}

test('passes on a valid bump', () => {
  const r = scenario('0.2.0', '0.2.1')
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /version OK: 0\.2\.1 > 0\.2\.0/)
})

test('semver compare is numeric, not lexical (0.10.0 > 0.9.0)', () => {
  assert.equal(scenario('0.9.0', '0.10.0').code, 0)
})

test('fails when the version is unchanged and says what to change', () => {
  const r = scenario('0.2.0', '0.2.0')
  assert.equal(r.code, 1)
  assert.match(r.out, /Version not bumped/)
  assert.match(r.out, /for example 0\.2\.1/)
  assert.match(r.out, /plugin\.yaml/)
  assert.match(r.out, /package\.json/)
  assert.match(r.out, /dashboard\/manifest\.json/)
})

test('fails when the version goes backwards', () => {
  const r = scenario('0.3.0', '0.2.9')
  assert.equal(r.code, 1)
  assert.match(r.out, /went backwards/)
})

test('fails when the tag already exists', () => {
  const r = scenario('0.2.0', '0.2.1', ['v0.2.1'])
  assert.equal(r.code, 1)
  assert.match(r.out, /Tag v0\.2\.1 already exists/)
})

test('fails when lower than the highest existing tag', () => {
  const r = scenario('0.2.0', '0.2.1', ['v0.5.0'])
  assert.equal(r.code, 1)
  assert.match(r.out, /lower than the existing tag v0\.5\.0/)
})

test('fails when package.json disagrees with plugin.yaml', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vbump-'))
  mkdirSync(join(dir, 'dashboard'))
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 't@t')
  git(dir, 'config', 'user.name', 't')
  writeVersion(dir, '0.2.0')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-qm', 'base')
  writeVersion(dir, '0.2.1')
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '0.2.0' }))
  const run = spawnSync('node', [script, 'main'], { cwd: dir, encoding: 'utf8' })
  rmSync(dir, { recursive: true, force: true })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /package\.json says 0\.2\.0, plugin\.yaml says 0\.2\.1/)
})

test('the CI job runs the script on pull requests only', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8')
  assert.match(ci, /node scripts\/check-version-bump\.mjs/)
  assert.match(ci, /if: github\.event_name == 'pull_request'/)
})
