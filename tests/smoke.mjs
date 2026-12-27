import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { once } from 'node:events'

let server
if (!process.argv[2]) {
  const { createDeskServer } = await import('../src/http/server.ts')
  server = createDeskServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
}
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:' + server.address().port)
assert.ok(base.protocol === 'https:' || base.hostname === '127.0.0.1')
const origin = base.origin

async function visitor() {
  const first = await fetch(origin + '/api/profiles', { redirect: 'error' })
  assert.equal(first.status, 200)
  const cookie = first.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly/i)
  if (base.protocol === 'https:') assert.match(cookie, /; Secure/i)
  assert.equal((await first.json()).latestRunId, null)
  return async (path, payload, status = payload ? 202 : 200) => {
    const response = await fetch(origin + '/api/' + path, {
      method: payload ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { origin, cookie: cookie.split(';')[0], 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    assert.equal(response.status, status, path + ' returned ' + response.status)
    return response.json()
  }
}

async function finish(client, job, state) {
  for (let i = 0; i < 30; i++) {
    const report = await client('runs/' + job.id)
    if (report.result) {
      assert.equal(report.state, state)
      return report
    }
    await wait(500)
  }
  throw Error('No terminal event for ' + job.id)
}

try {
  const health = await fetch(origin + '/healthz', { redirect: 'error', signal: AbortSignal.timeout(120000) })
  assert.equal(health.status, 200)
  assert.equal((await health.json()).status, 'ok')
  for (const path of ['/', '/desk.js', '/desk.css', '/network.js']) {
    const asset = await fetch(origin + path, { redirect: 'error' })
    assert.equal(asset.status, 200)
    assert.ok((await asset.text()).length > 100)
  }
  const [alice, bob] = await Promise.all([visitor(), visitor()])
  const job = await alice('runs', { scenario: 'clean' })
  assert.equal((await bob('profiles')).latestRunId, null)
  const clean = await finish(alice, job, 'completed')
  assert.equal(clean.result.quote.deltaCents, 5000)
  const bad = await finish(bob, await bob('runs', { scenario: 'bad-work' }), 'rejected')
  assert.equal(bad.result.reason, 'wrong-amount')
  const recovery = await finish(bob, await bob('runs/' + bad.id + '/follow-up', {}), 'completed')
  assert.equal(recovery.result.quote.deltaCents, 5000)
  await bob('reset', {}, 200)
  assert.equal((await alice('profiles')).latestRunId, job.id)
  await alice('reset', {}, 200)
  console.log('Passed health, assets, two independent visitors, $50 audit, rejection, recovery and reset.')
} finally {
  server?.close()
}
