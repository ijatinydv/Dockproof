import assert from 'node:assert/strict'
import test from 'node:test'
import { dp104 } from '../fixtures/invoices.ts'
import { demoProfiles } from '../src/network/profiles.ts'
import { startReplay } from '../src/runtime/replay.ts'
import { createAuditSession } from '../src/runtime/run.ts'

test('replay uses pre-run input, profiles and scores even after the parent rewards its checker', async () => {
  const profiles = new Map(demoProfiles)
  const input = {
    ...dp104,
    evidence: {
      ...dp104.evidence,
      invoice: { ...dp104.evidence.invoice, freightLine: { ...dp104.evidence.invoice.freightLine } },
    },
  }
  const session = createAuditSession({ profiles })
  const handle = session.start(input)
  assert.deepEqual(startReplay(handle.captureReplay()), { kind: 'unavailable' })
  input.evidence.invoice.freightLine.billedCents = 80_000
  profiles.delete('spare')
  const parent = await handle.completion
  assert.equal(parent.result?.state, 'completed')
  assert.equal(session.getReputation('gauge', 'expedited').score, 54)

  const fork = startReplay(handle.captureReplay())
  assert.equal(fork.kind, 'started')
  const comparison = await fork.handle.completion
  assert.notEqual(comparison.id, parent.id)
  assert.equal(comparison.result?.state, 'completed')
  assert.equal(comparison.result.quote.deltaCents, 5_000)
  const discovery = comparison.events.find((event) => event.kind === 'discovery')
  assert.equal(discovery?.decision.kind, 'selected')
  assert.equal(discovery.decision.winner.id, 'spare')
  assert.ok(discovery.decision.exclusions.some(({ id, score, reason }) =>
    id === 'gauge' && score === 50 && reason === 'original-checker'))
  assert.deepEqual(handle.inspect(), parent)
  assert.equal(session.getReputation('spare', 'expedited').score, 50)
  assert.equal(fork.session.getReputation('spare', 'expedited').score, 54)
})

test('replay refuses unavailable and incompatible snapshots', async () => {
  assert.deepEqual(startReplay(undefined), { kind: 'unavailable' })
  const session = createAuditSession()
  const stopped = session.start(dp104)
  stopped.stop()
  assert.deepEqual(startReplay(stopped.captureReplay()), { kind: 'unavailable' })

  const handle = session.start(dp104)
  await handle.completion
  const captured = handle.captureReplay()
  assert.ok(captured)
  assert.deepEqual(startReplay({ ...captured, policyVersion: 'obsolete' }), { kind: 'incompatible' })
})
