import assert from 'node:assert/strict'
import test from 'node:test'
import { createScenario } from '../src/scenarios/catalog.ts'

test('a fictional sender claiming the assigned checker is rejected and only the sender is penalized', async () => {
  const scenario = createScenario('impersonation')
  assert.ok(scenario)
  const { session, input } = scenario
  const run = await session.start(input).completion
  assert.deepEqual(run.result, { state: 'rejected', reason: 'identity-mismatch' })

  const pricing = run.events.find((event) => event.kind === 'assignment' && event.stepId === 'pricing')
  assert.equal(pricing?.kind, 'assignment')
  assert.equal(pricing.assignment.actorId, 'gauge')
  const attempted = run.events.find((event) => event.kind === 'submission' && event.stepId === 'pricing')
  assert.equal(attempted?.kind, 'submission')
  assert.equal(attempted.claim.actorId, 'gauge')
  assert.deepEqual(attempted.decision, {
    kind: 'rejected', authenticatedActorId: 'mask', reason: 'identity-mismatch',
  })
  assert.equal(run.events.some((event) => event.kind === 'verification'), false)
  const changes = run.events.filter((event) => event.kind === 'reputation')
  assert.deepEqual(changes.map(({ outcome, before, after, scoreChange }) =>
    [outcome.kind, outcome.actorId, outcome.skill, before, after, scoreChange]),
  [['identity-misuse', 'mask', 'expedited', 50, 40, -10]])
  assert.equal(session.getReputation('mask', 'expedited').score, 40)
  assert.equal(session.getReputation('gauge', 'expedited').score, 50)
})
