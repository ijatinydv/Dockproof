import assert from 'node:assert/strict'
import test from 'node:test'
import { discover } from '../src/network/discovery.ts'
import type { DiscoveryRequest } from '../src/network/discovery.ts'
import { demoProfiles } from '../src/network/profiles.ts'
import {
  applyReputationOutcome,
  createReputationState,
  getSkillReputation,
} from '../src/network/reputation.ts'
import type { AuthenticatedOutcome } from '../src/network/reputation.ts'

const verifiedCheck = {
  runId: 'job-1',
  stepId: 'check',
  actorId: 'gauge',
  skill: 'standard',
  kind: 'verified-at-completion',
} as const satisfies AuthenticatedOutcome

test('a verified step earns four points and one completion once per run', () => {
  const initial = createReputationState()
  const earned = applyReputationOutcome(initial, verifiedCheck)
  const repeated = applyReputationOutcome(earned.state, verifiedCheck)
  const nextRun = applyReputationOutcome(earned.state, { ...verifiedCheck, runId: 'job-2' })

  assert.equal(earned.kind, 'applied')
  assert.deepEqual(earned.before, { score: 50, verifiedCompletions: 0 })
  assert.deepEqual(earned.after, { score: 54, verifiedCompletions: 1 })
  assert.equal(earned.scoreChange, 4)
  assert.equal(initial.scores.size, 0)
  assert.equal(initial.consumedOutcomes.size, 0)
  assert.equal(repeated.kind, 'duplicate')
  assert.equal(repeated.state, earned.state)
  assert.equal(repeated.scoreChange, 0)
  assert.deepEqual(nextRun.after, { score: 58, verifiedCompletions: 2 })
})

test('a false submission costs 15 and consumes the assigned step once', () => {
  const falseCheck = { ...verifiedCheck, kind: 'false-submission' } as const
  const penalty = applyReputationOutcome(createReputationState(), falseCheck)
  const repeated = applyReputationOutcome(penalty.state, falseCheck)
  const conflicting = applyReputationOutcome(penalty.state, verifiedCheck)

  assert.deepEqual(penalty.after, { score: 35, verifiedCompletions: 0 })
  assert.equal(penalty.scoreChange, -15)
  assert.equal(repeated.kind, 'duplicate')
  assert.equal(repeated.state, penalty.state)
  assert.equal(conflicting.kind, 'duplicate')
  assert.equal(conflicting.state, penalty.state)
})

test('misconduct penalties are limited per authenticated actor, run and category', () => {
  const impersonation = { ...verifiedCheck, actorId: 'mask', kind: 'identity-misuse' } as const
  const penalty = applyReputationOutcome(createReputationState(), impersonation)
  const repeated = applyReputationOutcome(penalty.state, {
    ...impersonation, stepId: 'second-step', skill: 'expedited',
  })
  const endorsement = applyReputationOutcome(penalty.state, {
    ...impersonation, kind: 'unauthorized-endorsement',
  })
  const anotherActor = applyReputationOutcome(endorsement.state, {
    ...impersonation, actorId: 'booster',
  })
  const nextRun = applyReputationOutcome(anotherActor.state, {
    ...impersonation, runId: 'job-2',
  })

  assert.equal(penalty.scoreChange, -10)
  assert.equal(repeated.kind, 'duplicate')
  assert.equal(repeated.state, penalty.state)
  assert.equal(endorsement.after.score, 30)
  assert.equal(anotherActor.after.score, 40)
  assert.equal(nextRun.after.score, 20)
  assert.equal(getSkillReputation(nextRun.state.scores, 'gauge', 'standard').score, 50)
  assert.equal(getSkillReputation(nextRun.state.scores, 'mask', 'expedited').score, 50)
})

test('rewards clamp at 100 while verified completions keep counting', () => {
  let state = createReputationState()
  for (let run = 1; run <= 12; run += 1) {
    state = applyReputationOutcome(state, { ...verifiedCheck, runId: String(run) }).state
  }
  const capped = applyReputationOutcome(state, { ...verifiedCheck, runId: '13' })
  const atCap = applyReputationOutcome(capped.state, { ...verifiedCheck, runId: '14' })

  assert.equal(capped.before.score, 98)
  assert.equal(capped.scoreChange, 2)
  assert.deepEqual(atCap.after, { score: 100, verifiedCompletions: 14 })
  assert.equal(atCap.scoreChange, 0)
})

test('penalties clamp at zero and report only the points actually lost', () => {
  const falseCheck = { ...verifiedCheck, kind: 'false-submission' } as const
  let state = createReputationState()
  for (let run = 1; run <= 3; run += 1) {
    state = applyReputationOutcome(state, { ...falseCheck, runId: String(run) }).state
  }
  const capped = applyReputationOutcome(state, { ...falseCheck, runId: '4' })
  const atCap = applyReputationOutcome(capped.state, { ...falseCheck, runId: '5' })

  assert.equal(capped.before.score, 5)
  assert.equal(capped.after.score, 0)
  assert.equal(capped.scoreChange, -5)
  assert.equal(atCap.after.score, 0)
  assert.equal(atCap.scoreChange, 0)
})

test('abstention, cancellation and unavailable partners leave reputation unchanged', () => {
  const state = applyReputationOutcome(createReputationState(), verifiedCheck).state
  for (const reason of ['abstention', 'cancellation', 'unavailable'] as const) {
    const result = applyReputationOutcome(state, { ...verifiedCheck, kind: 'neutral', reason })
    assert.equal(result.kind, 'neutral')
    assert.equal(result.state, state)
    assert.equal(result.after.score, 54)
    assert.equal(result.scoreChange, 0)
  }
})

test('a verified outcome can swap the standard checker while expedited stays unchanged', () => {
  const initial = createReputationState()
  const updated = applyReputationOutcome(initial, { ...verifiedCheck, actorId: 'spare' })
  const standard: DiscoveryRequest = {
    requesterId: 'piper', skill: 'standard', requiredAction: 'check-rate',
  }
  const expedited: DiscoveryRequest = { ...standard, skill: 'expedited' }
  const before = discover(demoProfiles, initial.scores, standard)
  const after = discover(demoProfiles, updated.state.scores, standard)

  assert.equal(before.kind, 'selected')
  assert.equal(after.kind, 'selected')
  assert.equal(before.winner.id, 'gauge')
  assert.equal(after.winner.id, 'spare')
  assert.deepEqual(
    discover(demoProfiles, updated.state.scores, expedited),
    discover(demoProfiles, initial.scores, expedited),
  )
})
