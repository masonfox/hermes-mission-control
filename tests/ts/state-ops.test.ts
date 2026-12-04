import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { archiveReadFirst } from '../../src/data/state-ops.ts'

test('archiving marks the report read first; a failed read archives nothing and is surfaced', async () => {
  const log: string[] = []
  const ok = await archiveReadFirst(
    async () => log.push('read'),
    async () => {
      log.push('archive')
      return true
    },
    () => log.push('read-failed')
  )
  assert.equal(ok, true)
  assert.deepEqual(log, ['read', 'archive'])

  log.length = 0
  const failed = await archiveReadFirst(
    async () => {
      log.push('read')
      throw new Error('gateway down')
    },
    async () => {
      log.push('archive')
      return true
    },
    () => log.push('read-failed')
  )
  assert.equal(failed, false)
  assert.deepEqual(log, ['read', 'read-failed'])

  // An archive write failure is reported back (the state op toasts it itself).
  assert.equal(
    await archiveReadFirst(
      async () => undefined,
      async () => false,
      () => undefined
    ),
    false
  )
})

test('both archive entry points (the Archive button and the e shortcut) use the shared read-first action', () => {
  const reports = readFileSync('src/ui/report-viewer.tsx', 'utf8') // the viewer's Archive button (reports-modal)
  const page = readFileSync('src/ui/page.tsx', 'utf8')
  assert.match(reports, /ctl\.archiveReport\(/)
  assert.doesNotMatch(reports, /op: 'archive'/)
  assert.doesNotMatch(readFileSync('src/ui/reports.tsx', 'utf8'), /op: 'archive'/)
  assert.match(page, /archiveReadFirst\(/)
  assert.equal(page.match(/op: 'archive'/g)?.length, 1) // only inside archiveReport
  assert.match(page, /void archiveReport\(report\.item\.route \?\? report\.item\.profile/)
})
