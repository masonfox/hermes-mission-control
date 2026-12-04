import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hyphenSegments, MAX_KEEP } from '../../src/core/hyphen-words.ts'

const TITLE = "Arm the dead-man's switch for the nightly re-index of the ingest queue"

test('hyphenated words of up to 24 characters are kept whole: "dead-man\'s" and "re-index"', () => {
  const segs = hyphenSegments(TITLE)
  assert.deepEqual(
    segs.filter(s => s.keep).map(s => s.text),
    ["dead-man's", 're-index']
  )
  // Joining every segment gives the title back unchanged (copy and search see the same text).
  assert.equal(segs.map(s => s.text).join(''), TITLE)
})

test('tokens longer than 24 characters (paths, slugs) are not kept, so they can break anywhere', () => {
  const slug = 'state-of-the-art-catalog-migration'
  assert.ok(slug.length > MAX_KEEP)
  const segs = hyphenSegments(`Re-check after the ${slug}`)
  assert.deepEqual(
    segs.filter(s => s.keep).map(s => s.text),
    ['Re-check']
  )
  const exactly = `${'a'.repeat(MAX_KEEP - 2)}-b`
  assert.equal(exactly.length, MAX_KEEP)
  assert.deepEqual(hyphenSegments(exactly), [{ text: exactly, keep: true }])
  assert.deepEqual(hyphenSegments(`${exactly}c`), [{ text: `${exactly}c`, keep: false }])
})

test('a dash between spaces, a leading or trailing hyphen, and plain words are not marked', () => {
  const segs = hyphenSegments('Ingest - phase -one two- plain')
  assert.equal(
    segs.some(s => s.keep),
    false
  )
  assert.deepEqual(hyphenSegments(''), [])
})
