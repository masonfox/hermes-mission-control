import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AskBlock } from '../../src/core/ask-block.ts'
import {
  ASK_LIMITS,
  capText,
  decisionComment,
  firstSentence,
  hasDecisionButtons,
  parseAskBlock,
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

test('caps: question 200, option label 60, why 240; result never exceeds the cap', () => {
  const long = 'x'.repeat(500)
  const a = parseAskBlock(`ASK: ${long}\nOPTIONS: a=${long} | b=B\nWHY: ${long}`)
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
