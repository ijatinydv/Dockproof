import assert from 'node:assert/strict'
import test from 'node:test'
import { dp104 } from '../fixtures/invoices.ts'
import { heldOutNotes, trainingNotes } from '../fixtures/notes.ts'
import { classifyService, trainServiceClassifier } from '../src/agents/classifier.ts'
import { dispatchChecker } from '../src/agents/dispatcher.ts'
import { discover } from '../src/network/discovery.ts'
import { demoProfiles } from '../src/network/profiles.ts'

const model = trainServiceClassifier(trainingNotes)

for (const { note, service } of heldOutNotes) {
  test(`held-out ${service} note: ${note}`, () => {
    const result = classifyService(model, note)
    assert.equal(result.kind, 'classified')
    assert.equal(result.service, service)
    assert.ok(result.supportingTokens.length > 0)
  })
}

test('unknown words do not change the scores and an unknown-only note abstains', () => {
  assert.deepEqual(classifyService(model, 'RUSH! kumquat'), classifyService(model, 'rush'))
  const unknown = classifyService(model, 'Pallets crossed the river.')
  assert.equal(unknown.kind, 'abstain')
  assert.equal(unknown.reason, 'no-evidence')
  assert.deepEqual(unknown.recognizedTokens, [])
})

test('competing evidence with a nonzero log margin below 0.5 abstains', () => {
  const ambiguous = classifyService(model, 'Routine, express or rush?')
  assert.equal(ambiguous.kind, 'abstain')
  assert.equal(ambiguous.reason, 'near-tie')
  assert.ok(ambiguous.margin > 0 && ambiguous.margin < 0.5)
})

test('Piper sends a skill-based discovery request using only the DP-104 note', () => {
  const dispatch = dispatchChecker(model, dp104.note)
  assert.equal(dispatch.kind, 'request-checker')
  assert.deepEqual(dispatch.classification.supportingTokens, ['urgent', 'priority'])
  assert.deepEqual(dispatch.request, {
    requesterId: 'piper', skill: 'expedited', requiredAction: 'check-rate',
  })
  assert.equal(discover(demoProfiles, new Map(), dispatch.request).kind, 'selected')
})

test('Piper abstains on an ambiguous note without requesting a checker', () => {
  const dispatch = dispatchChecker(model, 'routine urgent')
  assert.equal(dispatch.kind, 'abstain')
  assert.equal(dispatch.classification.reason, 'near-tie')
  assert.equal(dispatch.classification.margin, 0)
})
