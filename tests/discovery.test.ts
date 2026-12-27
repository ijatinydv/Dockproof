import assert from 'node:assert/strict'
import test from 'node:test'
import { discover } from '../src/network/discovery.ts'
import type { DiscoveryRequest } from '../src/network/discovery.ts'
import { createProfileDirectory, demoProfiles, getProfile } from '../src/network/profiles.ts'
import type { ReputationScores, SkillReputation } from '../src/network/reputation.ts'

test('demo profiles have distinct owners and role-specific skills and permissions', () => {
  assert.equal(demoProfiles.size, 5)
  const piper = getProfile(demoProfiles, 'piper')
  const atlas = getProfile(demoProfiles, 'atlas')
  const spare = getProfile(demoProfiles, 'spare')
  const folio = getProfile(demoProfiles, 'folio')
  assert.equal(new Set([piper.owner, atlas.owner, spare.owner, folio.owner]).size, 4)
  assert.deepEqual(piper.skills, ['dispatch'])
  assert.deepEqual(piper.allowedActions, ['discover'])
  const gauge = getProfile(demoProfiles, 'gauge')
  assert.deepEqual(atlas.skills, ['standard'])
  assert.deepEqual(gauge.skills, ['expedited'])
  assert.deepEqual(spare.skills, ['standard', 'expedited'])
  for (const checker of [atlas, spare, gauge]) {
    assert.deepEqual(checker.allowedActions, ['check-rate'])
  }
  assert.deepEqual(folio.skills, ['draft'])
  assert.deepEqual(folio.allowedActions, ['write-draft'])
})

test('a directory rejects duplicate profile IDs', () => {
  const atlas = getProfile(demoProfiles, 'atlas')
  assert.throws(() => createProfileDirectory([atlas, { ...atlas, owner: 'Second owner' }]),
    /Duplicate profile ID: atlas/)
})

test('looking up an unknown profile fails explicitly', () => {
  assert.throws(() => getProfile(demoProfiles, 'unknown'), /Unknown profile ID: unknown/)
})

const standardCheck: DiscoveryRequest = {
  requesterId: 'piper',
  skill: 'standard',
  requiredAction: 'check-rate',
}

function standardScores(
  entries: Readonly<Record<string, SkillReputation>>,
): ReputationScores {
  return new Map(Object.entries(entries).map(([id, trust]) => [id, new Map([['standard', trust]])]))
}

test('discovery explains each excluded profile and admits a score of 40', () => {
  const piper = getProfile(demoProfiles, 'piper')
  const atlas = getProfile(demoProfiles, 'atlas')
  const directory = createProfileDirectory([
    ...demoProfiles.values(),
    { ...atlas, id: 'disabled', status: 'disabled' },
    { ...atlas, id: 'same-owner', owner: piper.owner },
    { ...atlas, id: 'no-permission', allowedActions: [] },
  ])
  const scores = standardScores({
    atlas: { score: 39, verifiedCompletions: 0 },
    spare: { score: 40, verifiedCompletions: 0 },
  })

  const decision = discover(directory, scores, standardCheck)

  assert.equal(decision.minimumScore, 40)
  assert.equal(decision.kind, 'selected')
  assert.equal(decision.winner.id, 'spare')
  assert.deepEqual(decision.candidates, [{ id: 'spare', score: 40, verifiedCompletions: 0 }])
  assert.deepEqual(decision.exclusions.map(({ id, reason }) => [id, reason]), [
    ['piper', 'self'],
    ['gauge', 'wrong-skill'],
    ['atlas', 'below-floor'],
    ['folio', 'wrong-skill'],
    ['disabled', 'disabled'],
    ['same-owner', 'same-owner'],
    ['no-permission', 'permission-denied'],
  ])
})

test('equal scores favor more verified completions', () => {
  const scores = standardScores({
    atlas: { score: 50, verifiedCompletions: 1 },
    spare: { score: 50, verifiedCompletions: 2 },
  })
  const decision = discover(demoProfiles, scores, standardCheck)
  assert.deepEqual(decision.candidates.map(({ id }) => id), ['spare', 'atlas'])
})

test('complete ties use ascending ID even when profiles are registered in reverse', () => {
  const directory = createProfileDirectory([...demoProfiles.values()].reverse())
  const decision = discover(directory, new Map(), standardCheck)
  assert.deepEqual(decision.candidates, [
    { id: 'atlas', score: 50, verifiedCompletions: 0 },
    { id: 'spare', score: 50, verifiedCompletions: 0 },
  ])
})

test('the requested skill score can swap the winner despite fewer completions', () => {
  const before = standardScores({ atlas: { score: 50, verifiedCompletions: 3 } })
  const after = standardScores({
    atlas: { score: 50, verifiedCompletions: 3 },
    spare: { score: 51, verifiedCompletions: 0 },
  })
  const original = discover(demoProfiles, before, standardCheck)
  const updated = discover(demoProfiles, after, standardCheck)
  assert.equal(original.kind, 'selected')
  assert.equal(updated.kind, 'selected')
  assert.equal(original.winner.id, 'atlas')
  assert.equal(updated.winner.id, 'spare')
})

test('discovery returns an explicit no-match decision with exclusions', () => {
  const decision = discover(demoProfiles, new Map(), { ...standardCheck, skill: 'dispatch' })
  assert.equal(decision.kind, 'no-match')
  assert.deepEqual(decision.candidates, [])
  assert.equal(decision.exclusions.length, demoProfiles.size)
})
