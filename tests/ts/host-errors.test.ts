// The REST error readers (src/data/host.ts): isConflict decides a 409 stale-card conflict from the status first,
// then only from a leading "409" or a top-level "stale" body error; errorStep names the failed step.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { errorStep, isCliFailure, isConflict, isMissingRoute } from '../../src/data/host.ts'

test('a structured status decides: 409 is a conflict, any other status is not', () => {
  assert.equal(isConflict(Object.assign(new Error('boom'), { status: 409 })), true)
  assert.equal(isConflict(Object.assign(new Error('boom'), { statusCode: 409 })), true)
  assert.equal(isConflict({ response: { status: 409 } }), true)
  assert.equal(isConflict(Object.assign(new Error('409: {"error":"stale"}'), { status: 502 })), false)
})

test('without a status field: a leading 409 in the message, or a top-level stale body error', () => {
  assert.equal(isConflict(new Error('409: {"error":"stale","event_id":21}')), true)
  assert.equal(isConflict(new Error('  409 Conflict')), true)
  assert.equal(isConflict(new Error('400: {"error":"stale"}')), true)
  assert.equal(isConflict('{"error":"stale"}'), true)
})

test('"conflict" or "stale" inside another error detail is not a conflict', () => {
  assert.equal(isConflict(new Error('502: {"error":"cli_failed","step":"comment","detail":"merge conflict"}')), false)
  assert.equal(isConflict(new Error('502: {"error":"cli_failed","detail":"stale lock file"}')), false)
  assert.equal(isConflict(new Error('502: {"error":"cli_failed","detail":"exit 409"}')), false)
  assert.equal(isConflict(new Error('network conflict')), false)
  assert.equal(isConflict(null), false)
})

test('errorStep still reads the step from the message or a structured body', () => {
  assert.equal(errorStep(new Error('502: {"error":"cli_failed","step":"unblock","code":1}')), 'unblock')
  assert.equal(errorStep({ body: { error: 'cli_failed', step: 'comment' } }), 'comment')
  assert.equal(errorStep(new Error('502: bad gateway')), null)
})

test('isMissingRoute: a bare 404/405 or framework "Not Found" is a stale backend; the backend\'s own not_found is not', () => {
  assert.equal(isMissingRoute(Object.assign(new Error('Not Found'), { status: 404 })), true)
  assert.equal(isMissingRoute(Object.assign(new Error('x'), { status: 405 })), true)
  assert.equal(isMissingRoute(new Error('404: {"detail":"Not Found"}')), true) // FastAPI's own 404 body
  assert.equal(isMissingRoute(new Error('404 Not Found')), true)
  assert.equal(isMissingRoute(new Error('Method Not Allowed')), true)
  assert.equal(isMissingRoute(new Error('404: {"error":"not_found"}')), false)
  assert.equal(isMissingRoute(new Error('502: {"error":"cli_failed"}')), false)
  assert.equal(isMissingRoute(null), false)
})

test('isCliFailure reads cli_failed from the message or a structured body', () => {
  assert.equal(isCliFailure(new Error('502: {"error":"cli_failed","step":"comment"}')), true)
  assert.equal(isCliFailure({ body: { error: 'cli_failed' } }), true)
  assert.equal(isCliFailure(new Error('502: bad gateway')), false)
  assert.equal(isCliFailure(new Error('409: {"error":"stale"}')), false)
})
