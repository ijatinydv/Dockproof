import assert from 'node:assert/strict'
import test from 'node:test'
import { dp104 } from '../fixtures/invoices.ts'
import { demoProfiles } from '../src/network/profiles.ts'
import type { ReputationScores } from '../src/network/reputation.ts'
import { startReplay, summarizeComparison } from '../src/runtime/replay.ts'
import { createAuditSession } from '../src/runtime/run.ts'
import { createScenario } from '../src/scenarios/catalog.ts'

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

test('an honest checker replaces a rejected checker and independently verifies the dispute', async () => {
  const scenario = createScenario('bad-work')
  assert.ok(scenario)
  const handle = scenario.session.start(scenario.input)
  const parent = await handle.completion
  assert.deepEqual(parent.result, { state: 'rejected', reason: 'wrong-amount' })
  const original = summarizeComparison(parent)
  assert.equal(original.discovery?.kind, 'selected')
  assert.equal(original.discovery.winner.id, 'anchor')
  assert.deepEqual(original.pricing?.priceComparison, { claimedDeltaCents: 0, expectedDeltaCents: 5_000 })

  const fork = startReplay(handle.captureReplay())
  assert.equal(fork.kind, 'started')
  const result = await fork.handle.completion
  const alternative = summarizeComparison(result)
  assert.equal(alternative.discovery?.kind, 'selected')
  assert.equal(alternative.discovery.winner.id, 'gauge')
  assert.ok(alternative.discovery.exclusions.some(({ id, reason, score }) =>
    id === 'anchor' && reason === 'original-checker' && score === 50))
  assert.equal(result.result?.state, 'completed')
  assert.equal(result.result.quote.deltaCents, 5_000)
  assert.match(result.result.draft.text, /Service record SERVICE-104/)
  assert.equal(fork.session.getReputation('gauge', 'expedited').score, 54)
  assert.equal(scenario.session.getReputation('anchor', 'expedited').score, 35)
  assert.equal(scenario.session.getReputation('gauge', 'expedited').score, 50)
  assert.deepEqual(handle.inspect(), parent)
})

test('replay explains why no alternative qualifies and grants no reputation', async () => {
  const scores: ReputationScores = new Map([
    ['spare', new Map([['expedited', { score: 39, verifiedCompletions: 0 }]])],
  ])
  const session = createAuditSession({ startingScores: scores })
  const handle = session.start(dp104)
  const parent = await handle.completion
  assert.equal(parent.result?.state, 'completed')

  const fork = startReplay(handle.captureReplay())
  assert.equal(fork.kind, 'started')
  const result = await fork.handle.completion
  assert.deepEqual(result.result, { state: 'failed', reason: 'no-alternative-checker' })
  const alternative = summarizeComparison(result)
  assert.equal(alternative.discovery?.kind, 'no-match')
  assert.deepEqual(alternative.discovery.candidates, [])
  assert.deepEqual(alternative.discovery.exclusions
    .filter(({ id }) => id === 'gauge' || id === 'spare')
    .map(({ id, reason }) => [id, reason]), [
    ['gauge', 'original-checker'], ['spare', 'below-floor'],
  ])
  assert.equal(alternative.pricing, undefined)
  assert.deepEqual(alternative.scores, [])
  assert.equal(fork.session.getReputation('spare', 'expedited').score, 39)
  assert.deepEqual(handle.inspect(), parent)
})

test('repeated comparisons start from the same pre-run scores after later normal jobs', async () => {
  const session = createAuditSession()
  await session.start(dp104).completion
  const handle = session.start(dp104)
  const original = await handle.completion
  await session.start(dp104).completion
  const liveGauge = session.getReputation('gauge', 'expedited')
  assert.deepEqual(liveGauge, { score: 62, verifiedCompletions: 3 })

  const first = startReplay(handle.captureReplay())
  const second = startReplay(handle.captureReplay())
  assert.equal(first.kind, 'started')
  assert.equal(second.kind, 'started')
  const results = await Promise.all([first.handle.completion, second.handle.completion])
  assert.notEqual(results[0].id, results[1].id)
  for (const result of results) {
    const comparison = summarizeComparison(result)
    assert.equal(result.result?.state, 'completed')
    assert.equal(comparison.discovery?.kind, 'selected')
    assert.equal(comparison.discovery.winner.id, 'spare')
    assert.equal(comparison.discovery.exclusions.find(({ id }) => id === 'gauge')?.score, 54)
    assert.deepEqual(comparison.scores.map(({ actorId, before, after }) => [actorId, before, after]), [
      ['piper', 54, 58], ['spare', 50, 54], ['folio', 54, 58],
    ])
  }
  assert.equal(startReplay(first.handle.captureReplay()).kind, 'unavailable')
  assert.equal(session.getReputation('spare', 'expedited').score, 50)
  assert.deepEqual(session.getReputation('gauge', 'expedited'), liveGauge)
  assert.deepEqual(handle.inspect(), original)
})
