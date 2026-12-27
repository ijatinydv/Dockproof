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

test('the review batch rejects both fictional senders and their retries without crediting Booster', async () => {
  const scenario = createScenario('reviews')
  assert.ok(scenario)
  const { session, input } = scenario
  const run = await session.start(input).completion
  assert.deepEqual(run.result, { state: 'rejected', reason: 'unauthorized-endorsement' })
  assert.equal(run.events.some((event) => event.kind === 'verification'), false)

  const attempts = run.events.filter((event) => event.kind === 'submission')
    .filter((event) => event.stepId === 'pricing')
  const senders = ['reviewer-one', 'reviewer-two', 'reviewer-one', 'reviewer-two']
  assert.deepEqual(attempts.map(({ decision }) => decision), senders.map((authenticatedActorId) => ({
    kind: 'rejected', authenticatedActorId, reason: 'unauthorized-endorsement',
  })))
  for (const { claim } of attempts) {
    assert.equal(claim.action, 'endorse')
    assert.equal(claim.beneficiaryId, 'booster')
  }
  const changes = run.events.filter((event) => event.kind === 'reputation')
  assert.deepEqual(changes.map(({ outcome, decision, before, after, scoreChange }) =>
    [outcome.kind, outcome.actorId, decision, before, after, scoreChange]), [
    ['unauthorized-endorsement', 'reviewer-one', 'applied', 50, 40, -10],
    ['unauthorized-endorsement', 'reviewer-two', 'applied', 50, 40, -10],
    ['unauthorized-endorsement', 'reviewer-one', 'duplicate', 40, 40, 0],
    ['unauthorized-endorsement', 'reviewer-two', 'duplicate', 40, 40, 0],
  ])
  assert.equal(session.getReputation('booster', 'expedited').score, 50)
  assert.equal(session.getReputation('reviewer-one', 'expedited').score, 40)
  assert.equal(session.getReputation('reviewer-two', 'expedited').score, 40)
})
