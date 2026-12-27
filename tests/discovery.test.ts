import assert from 'node:assert/strict'
import test from 'node:test'
import { createProfileDirectory, demoProfiles, getProfile } from '../src/network/profiles.ts'

test('demo profiles have distinct owners and role-specific skills and permissions', () => {
  assert.equal(demoProfiles.size, 4)
  const piper = getProfile(demoProfiles, 'piper')
  const gauge = getProfile(demoProfiles, 'gauge')
  const spare = getProfile(demoProfiles, 'spare')
  const folio = getProfile(demoProfiles, 'folio')
  assert.equal(new Set([piper.owner, gauge.owner, spare.owner, folio.owner]).size, 4)
  assert.deepEqual(piper.skills, ['dispatch'])
  assert.deepEqual(piper.allowedActions, ['discover'])
  for (const checker of [gauge, spare]) {
    assert.deepEqual(checker.skills, ['standard', 'expedited'])
    assert.deepEqual(checker.allowedActions, ['check-rate'])
  }
  assert.deepEqual(folio.skills, ['draft'])
  assert.deepEqual(folio.allowedActions, ['write-draft'])
})

test('a directory rejects duplicate profile IDs', () => {
  const gauge = getProfile(demoProfiles, 'gauge')
  assert.throws(() => createProfileDirectory([gauge, { ...gauge, owner: 'Second owner' }]),
    /Duplicate profile ID: gauge/)
})

test('looking up an unknown profile fails explicitly', () => {
  assert.throws(() => getProfile(demoProfiles, 'unknown'), /Unknown profile ID: unknown/)
})
