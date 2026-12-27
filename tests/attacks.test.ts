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

test('an assigned checker’s false total is rejected and the next audit excludes that checker', async () => {
  const scenario = createScenario('bad-work')
  assert.ok(scenario)
  const { session, input } = scenario
  const run = await session.start(input).completion
  assert.deepEqual(run.result, { state: 'rejected', reason: 'wrong-amount' })
  const discovery = run.events.find((event) => event.kind === 'discovery')
  assert.equal(discovery?.decision.kind, 'selected')
  assert.deepEqual(discovery.decision.winner, { id: 'anchor', score: 50, verifiedCompletions: 0 })
  const submission = run.events.find((event) => event.kind === 'submission' && event.stepId === 'pricing')
  assert.equal(submission?.kind, 'submission')
  assert.deepEqual(submission.decision, { kind: 'accepted', authenticatedActorId: 'anchor' })
  const verification = run.events.find((event) => event.kind === 'verification')
  assert.equal(verification?.decision, 'rejected')
  assert.deepEqual(verification.priceComparison, { claimedDeltaCents: 0, expectedDeltaCents: 5_000 })
  assert.equal(run.events.some((event) => event.stepId === 'drafting'), false)
  const changes = run.events.filter((event) => event.kind === 'reputation')
  assert.deepEqual(changes.map(({ outcome, before, after, scoreChange }) =>
    [outcome.kind, outcome.actorId, before, after, scoreChange]), [
    ['false-submission', 'anchor', 50, 35, -15],
  ])
  assert.equal(session.getReputation('gauge', 'expedited').score, 50)

  const next = await session.start(input).completion
  const found = next.events.find((event) => event.kind === 'discovery')
  assert.equal(found?.decision.kind, 'selected')
  assert.equal(found.decision.winner.id, 'gauge')
  assert.ok(found.decision.exclusions.some(({ id, score, reason }) =>
    id === 'anchor' && score === 35 && reason === 'below-floor'))
  assert.equal(next.result?.state, 'completed')
  assert.equal(next.result.quote.deltaCents, 5_000)
  assert.equal(session.getReputation('anchor', 'expedited').score, 35)
})

test('the fresh honest control verifies the cited draft and only awards completion rewards', async () => {
  const scenario = createScenario('clean')
  assert.ok(scenario)
  const run = await scenario.session.start(scenario.input).completion
  assert.equal(run.result?.state, 'completed')
  assert.equal(run.result.quote.deltaCents, 5_000)
  assert.match(run.result.draft.text, /reduce the freight charge by \$50\.00/)
  assert.match(run.result.draft.text, /Invoice line DP-104\/1/)
  const changes = run.events.filter((event) => event.kind === 'reputation')
  assert.deepEqual(changes.map(({ outcome, scoreChange }) => [outcome.actorId, outcome.kind, scoreChange]), [
    ['piper', 'verified-at-completion', 4],
    ['gauge', 'verified-at-completion', 4],
    ['folio', 'verified-at-completion', 4],
  ])
})
