import assert from 'node:assert/strict'
import test from 'node:test'
import { openAssignment } from '../src/network/identity.ts'
import type { Assignment, GateDecision } from '../src/network/identity.ts'
import { demoProfiles } from '../src/network/profiles.ts'
import { createRunEventLog } from '../src/runtime/events.ts'

const assignment: Assignment = {
  runId: 'run-1', stepId: 'pricing', actorId: 'gauge', action: 'check-rate', skill: 'expedited',
}

test('the bound sender is checked independently of the claim, run, step, and scope', () => {
  const log = createRunEventLog(assignment.runId)
  const bind = openAssignment(demoProfiles, assignment, () => true, (claim, decision) => {
    log.append({ kind: 'submission', stepId: assignment.stepId, claim, decision })
  })
  const cases: readonly [string, Partial<Assignment>, string][] = [
    ['spare', {}, 'identity-mismatch'],
    ['spare', { actorId: 'spare' }, 'wrong-assignee'],
    ['gauge', { runId: 'run-2' }, 'wrong-run'],
    ['gauge', { stepId: 'drafting' }, 'wrong-step'],
    ['gauge', { action: 'write-draft' }, 'wrong-scope'],
    ['gauge', { skill: 'standard' }, 'wrong-scope'],
  ]
  for (const [actorId, claimFields, reason] of cases) {
    const claim = { ...assignment, ...claimFields }
    assert.deepEqual(bind(actorId)({ claim, payload: 1 }), {
      kind: 'rejected', authenticatedActorId: actorId, reason,
    })
  }
  assert.deepEqual(log.read().map(({ sequence, runId }) => [sequence, runId]),
    cases.map((_, index) => [index + 1, assignment.runId]))
})

test('an assigned principal must still hold the permission and skill', () => {
  const denied = { ...assignment, actorId: 'folio' }
  const bind = openAssignment(demoProfiles, denied, () => true, () => {})
  assert.deepEqual(bind('folio')({ claim: denied, payload: 1 }), {
    kind: 'rejected', authenticatedActorId: 'folio', reason: 'permission-denied',
  })
})

test('only one sender can consume an assignment, and inactive submissions have no effects', () => {
  let active = true
  const decisions: GateDecision[] = []
  const bind = openAssignment(demoProfiles, assignment, () => active, (_, decision) => {
    decisions.push(decision)
  })
  const submit = bind('gauge')
  const proposal = { claim: assignment, payload: 'quote' }
  assert.deepEqual(submit(proposal), { kind: 'accepted', payload: 'quote' })
  assert.deepEqual(bind('gauge')(proposal), {
    kind: 'rejected', authenticatedActorId: 'gauge', reason: 'already-consumed',
  })
  active = false
  assert.deepEqual(submit(proposal), {
    kind: 'rejected', authenticatedActorId: 'gauge', reason: 'inactive-assignment',
  })
  assert.deepEqual(decisions.map(({ kind }) => kind), ['accepted', 'rejected'])
})
