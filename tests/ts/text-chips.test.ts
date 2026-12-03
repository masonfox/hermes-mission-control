import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { TextToken } from '../../src/core/text-chips.ts'
import { tokenize } from '../../src/core/text-chips.ts'

const LIVE = readFileSync(new URL('./fixtures/ask-block/t_4853ea09.reason.txt', import.meta.url), 'utf8')
const LIVE_WHY = (LIVE.split('\n').find(l => l.startsWith('WHY: ')) ?? '').slice('WHY: '.length)

const chips = (tokens: TextToken[]) => tokens.filter(t => t.kind !== 'text')
const joined = (tokens: TextToken[]) => tokens.map(t => t.value).join('')

test('live WHY: one path chip ending .epub, invalid_format as a code chip, text unchanged', () => {
  assert.ok(LIVE_WHY.length > 240)
  const tokens = tokenize(LIVE_WHY)
  assert.equal(joined(tokens), LIVE_WHY)
  const paths = tokens.filter(t => t.kind === 'path')
  assert.deepEqual(paths, [
    {
      kind: 'path',
      value: '/Users/example/.hermes/kanban/workspaces/t_4853ea09/convert/A Christmas Memory - Truman Capote.epub'
    }
  ])
  const codes = tokens.filter(t => t.kind === 'code').map(t => t.value)
  assert.ok(codes.includes('invalid_format'))
  assert.ok(codes.includes('preview_finalize'))
  assert.ok(!codes.includes('EPUB'))
  assert.ok(codes.every(c => !c.includes(' ')))
})

test('roots: ~/, drive letters, plain /', () => {
  assert.deepEqual(chips(tokenize('see ~/x/y now')), [{ kind: 'path', value: '~/x/y' }])
  assert.deepEqual(chips(tokenize('at C:\\a\\b today')), [{ kind: 'path', value: 'C:\\a\\b' }])
  assert.deepEqual(chips(tokenize('at C:/a/b')), [{ kind: 'path', value: 'C:/a/b' }])
  assert.deepEqual(chips(tokenize('/a/b')), [{ kind: 'path', value: '/a/b' }])
  assert.deepEqual(chips(tokenize('("/a/b/c")')), [{ kind: 'path', value: '/a/b/c' }])
})

test('backticks: inner text is the chip, path or code by content; delimiters dropped', () => {
  const tokens = tokenize('run `npm test` in `/srv/app` or `C:\\x`')
  assert.deepEqual(tokens, [
    { kind: 'text', value: 'run ' },
    { kind: 'code', value: 'npm test' },
    { kind: 'text', value: ' in ' },
    { kind: 'path', value: '/srv/app' },
    { kind: 'text', value: ' or ' },
    { kind: 'path', value: 'C:\\x' }
  ])
  assert.deepEqual(tokenize('a `` b'), [{ kind: 'text', value: 'a `` b' }])
  assert.deepEqual(tokenize('an `open quote'), [{ kind: 'text', value: 'an `open quote' }])
  assert.deepEqual(tokenize('`a\nb`'), [{ kind: 'text', value: '`a\nb`' }])
})

test('trailing punctuation is excluded from paths', () => {
  for (const [input, path] of [
    ['Saved to /a/b/c.', '/a/b/c'],
    ['Saved to /a/b/c, then', '/a/b/c'],
    ['(see /a/b/c)', '/a/b/c'],
    ['(see /a/b/file.txt).', '/a/b/file.txt']
  ] as const) {
    const tokens = tokenize(input)
    assert.deepEqual(chips(tokens), [{ kind: 'path', value: path }], input)
    assert.equal(joined(tokens), input)
  }
})

test('not paths: relative, too few separators, mid-word', () => {
  assert.deepEqual(chips(tokenize('a/b and a/b/c')), [])
  assert.deepEqual(chips(tokenize('in /tmp today')), [])
  assert.deepEqual(chips(tokenize('x/a/b and https://example.com/a/b')), [])
})

test('spaces in the last segment: extends to the first .ext, bounded at 120 characters', () => {
  assert.deepEqual(chips(tokenize('at /a/b/My File Name.pdf (2 MB)')), [
    { kind: 'path', value: '/a/b/My File Name.pdf' }
  ])
  assert.deepEqual(chips(tokenize('at /a/b/My File.pdf, ok')), [{ kind: 'path', value: '/a/b/My File.pdf' }])
  // A last segment that already has an extension does not extend.
  assert.deepEqual(chips(tokenize('at /a/b/c.txt and other.md')), [{ kind: 'path', value: '/a/b/c.txt' }])
  // A 200-character run of words with no extension: the path stops at the whitespace.
  const words = 'lorem ipsum '.repeat(17).slice(0, 200)
  assert.equal(words.length, 200)
  const input = `at /a/b/c ${words}`
  assert.deepEqual(chips(tokenize(input)), [{ kind: 'path', value: '/a/b/c' }])
  // An extension beyond 120 characters is not reached.
  const far = `at /a/b/c ${'x '.repeat(70)}end.pdf`
  assert.deepEqual(chips(tokenize(far)), [{ kind: 'path', value: '/a/b/c' }])
  // Never across a line break, and not when the run ended in trimmed punctuation.
  assert.deepEqual(chips(tokenize('at /a/b/c\nnext.pdf')), [{ kind: 'path', value: '/a/b/c' }])
  assert.deepEqual(chips(tokenize('at /a/b/c, then.pdf')), [{ kind: 'path', value: '/a/b/c' }])
  // "e.g." is not an extension.
  assert.deepEqual(chips(tokenize('at /a/b/c e.g. this')), [{ kind: 'path', value: '/a/b/c' }])
})

test('error codes: lower_snake, UPPER_SNAKE, errno, HTTP 4xx/5xx', () => {
  const input = 'Got ENOENT, then HTTP 502 and ERR_HTTP_HEADERS_SENT (invalid_format); HTTP 404.'
  const tokens = tokenize(input)
  assert.equal(joined(tokens), input)
  assert.deepEqual(chips(tokens), [
    { kind: 'code', value: 'ENOENT' },
    { kind: 'code', value: 'HTTP 502' },
    { kind: 'code', value: 'ERR_HTTP_HEADERS_SENT' },
    { kind: 'code', value: 'invalid_format' },
    { kind: 'code', value: 'HTTP 404' }
  ])
})

test('not codes: plain words, partial words, HTTP 200, EPUB', () => {
  assert.deepEqual(chips(tokenize('The EPUB and ERROR words, HTTP 200, HTTP 5023, foo_barX, x-a_b')), [])
  assert.deepEqual(chips(tokenize('ENOENTS ENOENT_ xENOENT')), [])
})

test('round trip: concatenation reproduces the input when there are no backticks', () => {
  for (const s of ['', 'plain', '/a/b/c', 'x ~/ y C: z /', ' (/a/b) "/c/d/e" ', LIVE]) {
    assert.equal(joined(tokenize(s)), s)
  }
  assert.deepEqual(tokenize(''), [])
})
