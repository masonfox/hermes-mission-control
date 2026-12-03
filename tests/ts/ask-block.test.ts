import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { AskBlock } from '../../src/core/ask-block.ts'
import {
  ASK_LIMITS,
  capText,
  decisionComment,
  decisionNote,
  firstSentence,
  hasDecisionButtons,
  parseAskBlock,
  parseLettered,
  parseReviewSummary
} from '../../src/core/ask-block.ts'

const KIERKEGAARD = [
  'ASK: Merge or keep both editions?',
  'OPTIONS: keep-both=Keep both, link as related | merge=Merge editions',
  'RECOMMEND: keep-both',
  'WHY: The Essential Kierkegaard is an anthology containing Fear and Trembling; the editions differ.',
  '',
  'Both records point at different ISBNs.'
].join('\n')

interface Row {
  name: string
  reason: string | null
  expect: Partial<AskBlock>
}

const rows: Row[] = [
  {
    name: 'spec: either/or ask with recommendation',
    reason: KIERKEGAARD,
    expect: {
      kind: 'either-or',
      question: 'Merge or keep both editions?',
      options: [
        { key: 'keep-both', label: 'Keep both, link as related' },
        { key: 'merge', label: 'Merge editions' }
      ],
      recommendation: 'keep-both',
      recommendationUnclear: false,
      why: 'The Essential Kierkegaard is an anthology containing Fear and Trembling; the editions differ.',
      detail: 'Both records point at different ISBNs.',
      fallback: null
    }
  },
  {
    name: 'spec: yes/no ask (RECOMMEND yes, no OPTIONS)',
    reason: 'ASK: Delete the stale backups?\nRECOMMEND: yes',
    expect: {
      kind: 'yes-no',
      question: 'Delete the stale backups?',
      recommendation: 'yes',
      options: [],
      fallback: null
    }
  },
  {
    name: 'yes/no recommending no',
    reason: 'ASK: Ship it today?\nRECOMMEND: No',
    expect: { kind: 'yes-no', recommendation: 'no' }
  },
  {
    name: 'spec: RECOMMEND names a key not in OPTIONS => options, no recommendation, unclear',
    reason: 'ASK: Which?\nOPTIONS: a=Alpha | b=Beta\nRECOMMEND: c',
    expect: { kind: 'either-or', recommendation: null, recommendationUnclear: true }
  },
  {
    name: 'RECOMMEND yes with OPTIONS is unclear',
    reason: 'ASK: Which?\nOPTIONS: a=Alpha | b=Beta\nRECOMMEND: yes',
    expect: { kind: 'either-or', recommendation: null, recommendationUnclear: true }
  },
  {
    name: 'spec: more than four options => no buttons',
    reason: 'ASK: Pick one\nOPTIONS: a=A | b=B | c=C | d=D | e=E\nRECOMMEND: a',
    expect: { kind: 'question', options: [], recommendation: null, fallback: 'too-many-options', question: 'Pick one' }
  },
  {
    name: 'exactly four options are fine',
    reason: 'ASK: Pick one\nOPTIONS: a=A | b=B | c=C | d=D',
    expect: { kind: 'either-or', recommendation: null, recommendationUnclear: false }
  },
  {
    name: 'spec: ASK only => question + reply, no buttons',
    reason: 'ASK: What should the folder be called?\n\nContext follows.',
    expect: {
      kind: 'question',
      question: 'What should the folder be called?',
      recommendation: null,
      recommendationUnclear: false,
      detail: 'Context follows.',
      fallback: null
    }
  },
  {
    name: 'ASK with an unknown RECOMMEND and no OPTIONS is a question marked unclear',
    reason: 'ASK: Which shelf?\nRECOMMEND: top',
    expect: { kind: 'question', recommendation: null, recommendationUnclear: true }
  },
  {
    name: 'spec: legacy free-text reason',
    reason: "Preview done, nothing merged. Awaiting Mason's approval per group.",
    expect: {
      kind: 'free-text',
      question: 'Preview done, nothing merged.',
      detail: "Preview done, nothing merged. Awaiting Mason's approval per group.",
      options: [],
      recommendation: null,
      fallback: 'no-ask-block'
    }
  },
  {
    name: 'labels are case-insensitive',
    reason: 'ask: Go?\noptions: go=Go | stop=Stop\nRecommend: GO\nwhy: because',
    expect: { kind: 'either-or', question: 'Go?', recommendation: 'go', why: 'because' }
  },
  {
    name: 'CRLF line endings',
    reason: 'ASK: Go?\r\nOPTIONS: go=Go | stop=Stop\r\nRECOMMEND: stop\r\n\r\nDetail line\r\nsecond',
    expect: { kind: 'either-or', recommendation: 'stop', detail: 'Detail line\nsecond' }
  },
  {
    name: 'leading blank lines and surrounding whitespace',
    reason: '\n\n   \n  ASK:   Go?  \n OPTIONS:  go = Go  |  stop = Stop  \nRECOMMEND:  go ',
    expect: {
      kind: 'either-or',
      question: 'Go?',
      options: [
        { key: 'go', label: 'Go' },
        { key: 'stop', label: 'Stop' }
      ],
      recommendation: 'go'
    }
  },
  {
    name: 'unknown labels are ignored',
    reason: 'ASK: Go?\nPRIORITY: high\nRECOMMEND: yes',
    expect: { kind: 'yes-no', recommendation: 'yes' }
  },
  {
    name: 'duplicate labels: the first wins',
    reason: 'ASK: First?\nASK: Second?\nRECOMMEND: no\nRECOMMEND: yes',
    expect: { kind: 'yes-no', question: 'First?', recommendation: 'no' }
  },
  {
    name: 'duplicate option keys are invalid => no buttons',
    reason: 'ASK: Go?\nOPTIONS: a=One | a=Two',
    expect: { kind: 'question', options: [], fallback: 'invalid-options' }
  },
  {
    name: 'empty option label is invalid',
    reason: 'ASK: Go?\nOPTIONS: a= | b=Two',
    expect: { kind: 'question', fallback: 'invalid-options' }
  },
  {
    name: 'uppercase / underscore / spaced keys are invalid',
    reason: 'ASK: Go?\nOPTIONS: Keep_Both=Keep | merge=Merge',
    expect: { kind: 'question', fallback: 'invalid-options' }
  },
  {
    name: 'a segment without "=" is invalid',
    reason: 'ASK: Go?\nOPTIONS: keep | merge=Merge',
    expect: { kind: 'question', fallback: 'invalid-options' }
  },
  {
    name: 'a single option is not an either/or',
    reason: 'ASK: Go?\nOPTIONS: go=Go',
    expect: { kind: 'question', fallback: 'invalid-options' }
  },
  {
    name: 'trailing empty option segments are ignored',
    reason: 'ASK: Go?\nOPTIONS: go=Go | stop=Stop |',
    expect: { kind: 'either-or' }
  },
  {
    name: 'empty ASK value => free text',
    reason: 'ASK:\nRECOMMEND: yes',
    expect: { kind: 'free-text', fallback: 'no-ask-block' }
  },
  {
    name: 'labeled lines after prose are not an ask block',
    reason: 'We need you.\nASK: Go?\nRECOMMEND: yes',
    expect: { kind: 'free-text', question: 'We need you.' }
  },
  {
    name: 'block ends at the first unlabeled line',
    reason: 'ASK: Go?\nRECOMMEND: yes\nmore prose here\nWHY: ignored',
    expect: { kind: 'yes-no', why: null, detail: 'more prose here\nWHY: ignored' }
  },
  {
    name: 'ask after a blank line still starts the block (leading blanks skipped) but labels after the blank are detail',
    reason: 'ASK: Go?\n\nRECOMMEND: yes',
    expect: { kind: 'question', recommendation: null, detail: 'RECOMMEND: yes' }
  },
  {
    name: 'null reason',
    reason: null,
    expect: { kind: 'free-text', question: '', detail: '' }
  },
  {
    name: 'colon in the free-text first line with a multi-word prefix is not a label',
    reason: 'Waiting on Mason: confirm the NAS path.',
    expect: { kind: 'free-text', question: 'Waiting on Mason: confirm the NAS path.' }
  }
]

for (const row of rows) {
  test(`ask block: ${row.name}`, () => {
    const got = parseAskBlock(row.reason)
    for (const [k, v] of Object.entries(row.expect)) {
      assert.deepEqual(got[k as keyof AskBlock], v, `${row.name}: ${k}`)
    }
  })
}

test('caps: question 200, option label 60, why 2000; result never exceeds the cap', () => {
  const long = 'x'.repeat(500)
  const a = parseAskBlock(`ASK: ${long}\nOPTIONS: a=${long} | b=B\nWHY: ${'x'.repeat(2500)}`)
  assert.equal(a.question.length, ASK_LIMITS.question)
  assert.ok(a.question.endsWith('…'))
  assert.equal(a.options[0]?.label.length, ASK_LIMITS.optionLabel)
  assert.equal(a.why?.length, ASK_LIMITS.why)
  assert.equal(parseAskBlock(`ASK: ${'y'.repeat(200)}`).question.length, 200)
  assert.equal(capText('  abc  ', 10), 'abc')
  assert.equal(firstSentence(long).length, 200)
})

test('free-text first sentence: punctuation, line breaks, no punctuation', () => {
  assert.equal(firstSentence('Need a call? The bot is stuck.'), 'Need a call?')
  assert.equal(firstSentence('Line one\nLine two.'), 'Line one')
  assert.equal(firstSentence('v1.2 is out. Upgrade?'), 'v1.2 is out.')
  assert.equal(firstSentence('No punctuation at all'), 'No punctuation at all')
})

test('free text never guesses options from prose', () => {
  const a = parseAskBlock('Should I merge or keep both? Options: merge, keep. I recommend keep.')
  assert.equal(a.kind, 'free-text')
  assert.deepEqual(a.options, [])
  assert.equal(a.recommendation, null)
  assert.equal(hasDecisionButtons(a), false)
})

test('buttons only for either/or and yes/no', () => {
  assert.equal(hasDecisionButtons(parseAskBlock(KIERKEGAARD)), true)
  assert.equal(hasDecisionButtons(parseAskBlock('ASK: x?\nRECOMMEND: yes')), true)
  assert.equal(hasDecisionButtons(parseAskBlock('ASK: x?')), false)
})

test('the parser is deterministic', () => {
  assert.deepEqual(parseAskBlock(KIERKEGAARD), parseAskBlock(KIERKEGAARD))
})

test('decision comment: option with a note, yes/no, empty note', () => {
  assert.equal(
    decisionComment('keep-both', 'Keep both, link as related', '  ok, but keep the audiobook edition separate \n'),
    'DECISION: keep-both (Keep both, link as related)\n\nok, but keep the audiobook edition separate'
  )
  assert.equal(decisionComment('yes'), 'DECISION: yes')
  assert.equal(decisionComment('no', null, '   '), 'DECISION: no')
  assert.equal(decisionComment('yes', null, 'go ahead'), 'DECISION: yes\n\ngo ahead')
  assert.equal(decisionComment('merge', 'Merge editions'), 'DECISION: merge (Merge editions)')
})

test('review summary RECOMMEND line', () => {
  assert.deepEqual(parseReviewSummary('RECOMMEND: accept\nAll tests pass.'), {
    recommendation: 'accept',
    text: 'All tests pass.'
  })
  assert.deepEqual(parseReviewSummary('recommend: Changes'), { recommendation: 'changes', text: '' })
  assert.deepEqual(parseReviewSummary('RECOMMEND: maybe\nx'), { recommendation: null, text: 'x' })
  assert.deepEqual(parseReviewSummary('Just a summary.'), { recommendation: null, text: 'Just a summary.' })
  assert.deepEqual(parseReviewSummary(null), { recommendation: null, text: '' })
})

// --- Lettered form (specs/ask-block-convention, design D6) ---

const LIVE = readFileSync(new URL('./fixtures/ask-block/t_4853ea09.reason.txt', import.meta.url), 'utf8')
const LIVE_LABELS = [
  'Upload the EPUB as a new Dock file, finalize it, then disca…',
  'Fallback: drop the EPUB in a fresh /Volumes/book-ingest fol…',
  'Do nothing; leave mobi 244 in the Dock'
]

test('lettered: live card t_4853ea09 (block event 3061)', () => {
  const a = parseAskBlock(LIVE)
  assert.equal(a.kind, 'either-or')
  assert.equal(a.lettered, true)
  assert.equal(a.fallback, null)
  assert.deepEqual(
    a.options.map(o => o.key),
    ['a', 'b', 'c']
  )
  assert.deepEqual(
    a.options.map(o => o.label),
    LIVE_LABELS
  )
  assert.equal(
    a.options[0]?.text,
    'Upload the EPUB as a new Dock file, finalize it, then discard 244 and dismiss request 143.'
  )
  assert.equal(
    a.options[1]?.text,
    'Fallback: drop the EPUB in a fresh /Volumes/book-ingest folder, discard 244, rescan, then dismiss request 143.'
  )
  assert.equal(a.options[2]?.text, 'Do nothing; leave mobi 244 in the Dock.')
  assert.equal(a.recommendation, 'a')
  assert.equal(a.recommendationUnclear, false)
  assert.ok(a.recommendationNote?.startsWith('Upload leaves 244'))
  assert.ok(a.recommendationNote?.endsWith('B is the fallback if upload fails.'))
  const whyLine = LIVE.split('\n').find(l => l.startsWith('WHY: ')) ?? ''
  assert.ok((a.why?.length ?? 0) > 240)
  assert.equal(a.why, whyLine.slice('WHY: '.length).trim())
  assert.equal(hasDecisionButtons(a), true)
})

test('lettered: live decision comment, with the full option text as the note', () => {
  const a = parseAskBlock(LIVE)
  const opt = a.options[0]
  assert.ok(opt !== undefined)
  assert.equal(
    decisionComment('a', LIVE_LABELS[0]),
    'DECISION: a (Upload the EPUB as a new Dock file, finalize it, then disca…)'
  )
  assert.equal(decisionComment(opt.key, opt.label), decisionComment('a', LIVE_LABELS[0]))
  assert.equal(
    decisionComment(opt.key, opt.label, decisionNote(opt, ' ship it ')),
    'DECISION: a (Upload the EPUB as a new Dock file, finalize it, then disca…)\n\n' +
      'Upload the EPUB as a new Dock file, finalize it, then discard 244 and dismiss request 143.\n\nship it'
  )
  // An option whose label already says everything adds nothing; key=label options pass the note through.
  const c = a.options[2]
  assert.ok(c !== undefined)
  assert.equal(decisionNote(c, null), '')
  assert.equal(decisionNote({ key: 'merge', label: 'Merge editions' }, '  ok '), 'ok')
})

const ask = (options: string, recommend?: string) =>
  parseAskBlock(`ASK: Keep it?\nOPTIONS: ${options}${recommend === undefined ? '' : `\nRECOMMEND: ${recommend}`}`)

test('lettered: out-of-sequence marker belongs to the current option', () => {
  const a = ask('(A) Keep it (see (C) below) (B) Drop it')
  assert.equal(a.kind, 'either-or')
  assert.deepEqual(a.options, [
    { key: 'a', label: 'Keep it (see (C) below)', text: 'Keep it (see (C) below)' },
    { key: 'b', label: 'Drop it', text: 'Drop it' }
  ])
})

test('lettered: a gap in the letters gives one option, invalid', () => {
  const a = ask('(A) Keep (C) Drop', 'A')
  assert.equal(a.kind, 'question')
  assert.equal(a.fallback, 'invalid-options')
  assert.equal(a.lettered, true)
  assert.deepEqual(a.options, [])
  assert.equal(hasDecisionButtons(a), false)
  const p = parseLettered('(A) Keep (C) Drop')
  assert.deepEqual(p, { ok: false, reason: 'invalid-options' })
})

test('lettered: empty option text is invalid', () => {
  const a = ask('(A) (B) Drop')
  assert.equal(a.fallback, 'invalid-options')
  assert.equal(hasDecisionButtons(a), false)
  assert.equal(ask('(A) Keep (B)').fallback, 'invalid-options')
})

test('lettered: five letters are too many', () => {
  const a = ask('(A) One (B) Two (C) Three (D) Four (E) Five')
  assert.equal(a.kind, 'question')
  assert.equal(a.fallback, 'too-many-options')
  assert.equal(hasDecisionButtons(a), false)
  assert.equal(ask('(a) One (b) Two (c) Three (d) Four').options.length, 4)
})

test('lettered: other list styles are not guessed', () => {
  for (const v of ['A) Keep  B) Drop', '1. Keep 2. Drop', 'a/b']) {
    const a = ask(v)
    assert.equal(a.kind, 'question', v)
    assert.equal(a.fallback, 'invalid-options', v)
    assert.equal(a.lettered, false, v)
    assert.deepEqual(a.options, [], v)
  }
})

test('lettered: key=label is tried first and unchanged', () => {
  const a = ask('keep=Keep it (A) | drop=Drop')
  assert.equal(a.lettered, false)
  assert.deepEqual(a.options, [
    { key: 'keep', label: 'Keep it (A)' },
    { key: 'drop', label: 'Drop' }
  ])
})

test('lettered: markers need whitespace before them, any case, label is the first sentence', () => {
  const a = ask('(a) Keep it. Then relink!(b) no (B) Drop? Yes really')
  assert.deepEqual(a.options, [
    { key: 'a', label: 'Keep it', text: 'Keep it. Then relink!(b) no' },
    { key: 'b', label: 'Drop?', text: 'Drop? Yes really' }
  ])
})

test('lettered: option text capped at 240, label at 60', () => {
  const a = ask(`(A) ${'x'.repeat(300)} (B) Drop`)
  assert.equal(a.options[0]?.text?.length, ASK_LIMITS.optionText)
  assert.ok(a.options[0]?.text?.endsWith('…'))
  assert.equal(a.options[0]?.label.length, ASK_LIMITS.optionLabel)
})

test('lettered RECOMMEND: letter with rationale', () => {
  const a = ask(
    '(A) Upload (B) Fallback',
    'A. Upload leaves 244 and request 143 untouched until the new copy is verified in the library, and B is the fallback if upload fails.'
  )
  assert.equal(a.recommendation, 'a')
  assert.ok(a.recommendationNote?.startsWith('Upload leaves 244'))
  assert.equal(a.recommendationUnclear, false)
  assert.equal(ask('(A) x (B) y', '(b): because').recommendationNote, 'because')
  assert.equal(ask('(A) x (B) y', `a ${'r'.repeat(300)}`).recommendationNote?.length, ASK_LIMITS.recommendationNote)
})

test('lettered RECOMMEND: bare letter and (B)', () => {
  for (const v of ['b', '(B)', 'B.']) {
    const a = ask('(A) Keep (B) Drop', v)
    assert.equal(a.recommendation, 'b', v)
    assert.equal(a.recommendationUnclear, false, v)
    assert.equal(a.recommendationNote, undefined, v)
    assert.equal('recommendationNote' in a, false, v)
  }
})

test('lettered RECOMMEND: letter with no option is unclear', () => {
  const a = ask('(A) One (B) Two (C) Three', 'D')
  assert.equal(a.kind, 'either-or')
  assert.equal(a.recommendation, null)
  assert.equal(a.recommendationUnclear, true)
  assert.equal(a.recommendationNote, undefined)
})

test('lettered RECOMMEND: a word starting with a letter, yes/no, are unclear', () => {
  for (const v of ['Approve it', 'yes', 'no', 'ab']) {
    const a = ask('(A) Keep (B) Drop', v)
    assert.equal(a.recommendation, null, v)
    assert.equal(a.recommendationUnclear, true, v)
  }
  const none = ask('(A) Keep (B) Drop')
  assert.equal(none.recommendation, null)
  assert.equal(none.recommendationUnclear, false)
})

test('non-lettered asks report lettered: false', () => {
  assert.equal(parseAskBlock(KIERKEGAARD).lettered, false)
  assert.equal(parseAskBlock('ASK: x?\nRECOMMEND: yes').lettered, false)
  assert.equal(parseAskBlock('plain prose').lettered, false)
  assert.equal(parseAskBlock(KIERKEGAARD).options[0]?.text, undefined)
})

test('long WHY kept: 650 characters', () => {
  const why = 'w'.repeat(650)
  assert.equal(parseAskBlock(`ASK: x?\nWHY: ${why}`).why, why)
})
