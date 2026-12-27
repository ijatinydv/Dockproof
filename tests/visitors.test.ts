import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { createDeskServer } from '../src/http/server.ts'
import { createVisitors } from '../src/http/visitors.ts'

const clock = { pause: async () => {} }

test('two browsers keep independent history, trial notes, commands and resets', async context => {
  const server = createDeskServer(clock).listen(0, '127.0.0.1')
  context.after(() => server.close())
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port
  const client = async () => {
    const response = await fetch(origin + '/api/profiles')
    const cookie = response.headers.get('set-cookie')!
    assert.match(cookie, /HttpOnly; SameSite=Strict/)
    assert.equal((await response.json()).latestRunId, null)
    return (path: string, command?: object) => fetch(origin + '/api/' + path, {
      headers: { cookie: cookie.split(';')[0]!, origin, 'content-type': 'application/json' },
      method: command ? 'POST' : 'GET', body: JSON.stringify(command),
    })
  }
  const [alice, bob] = await Promise.all([client(), client()])
  const trial = { note: 'Fictional scheduled freight', cents: 45500, service: 'standard' }
  const { id } = await (await alice('trials', trial)).json()
  assert.equal((await fetch(origin + '/api/runs/' + id)).status, 401)
  assert.equal((await bob('runs/' + id)).status, 404)
  for (const action of ['stop', 'replay', 'follow-up']) assert.equal((await bob('runs/' + id + '/' + action, {})).status, 404)
  const other = await (await bob('runs', { scenario: 'clean' })).json()
  assert.equal(other.id, id)
  assert.equal((await (await bob('runs/' + id)).json()).invoiceId, 'DP-104')
  assert.equal((await (await alice('runs/' + id)).json()).trial.note, trial.note)
  await bob('reset', {})
  assert.equal((await (await alice('profiles')).json()).latestRunId, id)
})

test('idle expiry, admission limit and throttling never reassign another visitor’s desk', () => {
  let time = 0
  const sessions = createVisitors(clock, true, () => time)
  const first = sessions.access('unknown=1', true, false)
  assert.match(first.cookie!, /^__Host-dockproof=.+; Secure$/)
  for (let i = 0; i < 60; i++) sessions.access(first.cookie, false, true)
  assert.throws(() => sessions.access(first.cookie, false, true), /limit/)
  assert.equal(sessions.access(first.cookie, false, false).desk, first.desk)
  time += 60_000
  assert.equal(sessions.access(first.cookie, false, true).desk, first.desk)
  for (let i = 1; i < 120; i++) sessions.access(undefined, true, false)
  assert.throws(() => sessions.access(undefined, true, false), /occupied/)
  time += 20 * 60_000
  sessions.sweep()
  assert.throws(() => sessions.access(first.cookie, false, false), /expired/)
  assert.notEqual(sessions.access(first.cookie, true, false).desk, first.desk)
})
