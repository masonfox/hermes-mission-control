import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createTranslator, enT, lookup } from '../../src/core/translate.ts'
import { en } from '../../src/i18n/en.ts'
import { registerMessages } from '../../src/i18n/register.ts'

const CORE = 'src/core'

function coreKeys(): string[] {
  const keys = new Set<string>()
  for (const f of readdirSync(CORE).filter(n => n.endsWith('.ts'))) {
    const src = readFileSync(`${CORE}/${f}`, 'utf8')
    for (const m of src.matchAll(/\bt\(\s*'([^']+)'/g)) if (m[1] !== undefined) keys.add(m[1])
  }
  return [...keys]
}

/** Every leaf of the bundle rendered with sample arguments. */
function allStrings(node: unknown, path = ''): [string, string][] {
  if (typeof node === 'string') return [[path, node]]
  if (typeof node === 'function') {
    const f = node as (...a: unknown[]) => unknown
    const out: [string, string][] = []
    for (const args of [[0, 0], [1, 1], [2, 2], [7, 7], ['ops', 3], ['ops', 'Title'], [['a', 'b', 'c']], ['x', null]]) {
      try {
        out.push([path, String(f(...args))])
      } catch {
        // An argument shape this function does not take (e.g. a number for `list`); other samples cover it.
      }
    }
    return out
  }
  if (typeof node === 'object' && node !== null) {
    return Object.entries(node).flatMap(([k, v]) => allStrings(v, path === '' ? k : `${path}.${k}`))
  }
  return []
}

test('every key referenced by core functions exists in the English bundle', () => {
  const keys = coreKeys()
  assert.ok(keys.length > 30, `found ${keys.length} keys`)
  for (const k of keys) {
    const v = lookup(en, k)
    assert.ok(typeof v === 'string' || typeof v === 'function', `missing key ${k}`)
  }
})

test('the bundle never says "retrying" (or any retr- word) except the user-initiated "Retry resume" button', () => {
  // A failed run is never described as being run again. The one exception is the button Mason presses himself
  // after a resume's unblock step failed (needs-you-queue "Resume failure is safe").
  const ALLOWED = new Map([['actions.retryResume', 'Retry resume']])
  const src = readFileSync('src/i18n/en.ts', 'utf8').replace("retryResume: 'Retry resume'", '')
  assert.doesNotMatch(src, /retr/i)
  for (const [path, s] of allStrings(en)) {
    if (ALLOWED.get(path) === s) continue
    assert.doesNotMatch(s, /retr/i, path)
  }
})

test('the bundle carries the spec wording', () => {
  const t = enT
  assert.equal(t('nav.label'), 'Mission Control')
  assert.equal(t('sections.needsYou'), 'Needs you')
  assert.equal(t('sections.inFlight'), 'In flight')
  assert.equal(t('sections.reports'), 'Reports')
  assert.deepEqual(
    ['decision', 'approval', 'clarify', 'review', 'failed'].map(k => t(`tags.${k}`)),
    ['Decision', 'Approval', 'Clarify', 'Review', 'Failed']
  )
  assert.equal(t('actions.openThread'), 'Open thread →')
  assert.equal(t('needsYou.replyHelper'), 'Type a reply to enable')
  assert.equal(t('needsYou.undoNote'), 'You can undo for 10 seconds.')
  assert.equal(t('actions.sendResume'), 'Send & resume')
  assert.equal(t('actions.sendNote'), 'Send note')
  assert.equal(t('actions.resumeWithoutReply'), 'Resume without reply')
  assert.equal(t('actions.moreActions'), 'More actions')
  assert.equal(t('actions.retryResume'), 'Retry resume')
  assert.equal(t('needsYou.resumeFailed'), 'Sent as a note · resume failed')
  assert.equal(t('needsYou.copied'), 'Copied')
  assert.deepEqual([t('actions.more'), t('actions.less')], ['More', 'Less'])
  assert.equal(t('needsYou.replyPlaceholder', 'librarian'), 'Reply to librarian…')
  assert.equal(t('reports.continueWith', 'default'), 'Continue with default')
  assert.equal(t('needsYou.recommends', 'Librarian'), 'Librarian recommends')
  assert.equal(t('needsYou.recommendationUnclear'), 'recommendation unclear')
  assert.equal(t('needsYou.empty'), 'Nothing needs you')
  assert.equal(t('needsYou.clarifyWaiting', 'Ops', 'Deploy check'), 'Ops is waiting for your answer in “Deploy check”')
  assert.equal(t('needsYou.clarifyWaiting', 'Ops', null), 'Ops is waiting for your answer')
  assert.equal(t('gaps.cantReach', 'librarian'), "Can't reach librarian")
  assert.equal(t('gaps.lastGood', '11:55 AM'), 'last good data 11:55 AM')
  assert.equal(t('page.allBots'), 'All bots')
  for (const k of ['unavailable', 'jobStateUnavailable', 'savedStateUnreadable', 'noScheduledJobs']) {
    assert.notEqual(t(`gaps.${k}`), `gaps.${k}`)
  }
})

test('translator: missing keys render as the key; non-leaf keys too', () => {
  const t = createTranslator({ a: { b: 'B', f: (n: number) => `n=${n}` } })
  assert.equal(t('a.b'), 'B')
  assert.equal(t('a.f', 3), 'n=3')
  assert.equal(t('a.zz'), 'a.zz')
  assert.equal(t('a'), 'a')
})

test('registerMessages registers { en } and returns the disposer', () => {
  let registered: unknown = null
  let disposed = false
  const dispose = registerMessages({
    i18n: {
      register: bundles => {
        registered = bundles
        return () => {
          disposed = true
        }
      },
      t: k => k,
      onLocaleChange: () => () => {}
    }
  })
  assert.deepEqual(registered, { en })
  dispose()
  assert.equal(disposed, true)
})
