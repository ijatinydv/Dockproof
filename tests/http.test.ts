import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import test from 'node:test'
import type { TestContext } from 'node:test'
import { createDeskServer } from '../src/http/server.ts'
import type { ComparisonSide } from '../src/runtime/replay.ts'
import type { RunClock } from '../src/runtime/run.ts'

const immediateClock: RunClock = { pause: async () => {} }
const pausedClock: RunClock = { pause: (_step, signal) => wait(60_000, undefined, { signal }) }

interface ResponseFields {
  readonly id: string
  readonly state: string
  readonly activeRunId: string | null
  readonly latestCleanRunId: string | null
  readonly error: string
  readonly events: readonly { readonly sequence: number; readonly kind: string }[]
  readonly profiles: readonly { readonly id: string; readonly scores: { readonly expedited?: { readonly score: number } } }[]
  readonly scoreChanges: readonly { readonly actorId: string; readonly before: number; readonly after: number }[]
  readonly comparison?: { readonly original: ComparisonSide; readonly alternative: ComparisonSide }
}

async function openDesk(context: TestContext, clock = immediateClock): Promise<{
  readonly get: (path: string) => Promise<Response>
  readonly post: (path: string, body?: string, origin?: string) => Promise<Response>
}> {
  const server = createDeskServer(clock)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  context.after(() => server.close())
  const address = server.address()
  assert.ok(address !== null && typeof address !== 'string')
  const origin = `http://127.0.0.1:${address.port}`
  const first = await fetch(origin + '/api/profiles')
  const cookie = first.headers.get('set-cookie')!.split(';')[0]!
  await first.json()
  return {
    get: (path) => fetch(origin + path, { headers: { cookie } }),
    post: (path, body, suppliedOrigin = origin) => fetch(origin + path, {
      method: 'POST', body, headers: { cookie, Origin: suppliedOrigin, 'Content-Type': 'application/json' },
    }),
  }
}

async function fields(response: Response, status = 200): Promise<ResponseFields> {
  assert.equal(response.status, status)
  return await response.json() as ResponseFields
}

test('the desk serves an allowlisted page and rejects invalid origin, bodies and cursors', async (context) => {
  const { get, post } = await openDesk(context)
  const page = await get('/')
  assert.equal(page.status, 200)
  assert.match(await page.text(), /Dockproof/)
  await fields(await get('/package.json'), 404)
  for (const input of ['{', '[]', '{"scenario":"unknown"}', '{"scenario":"clean","extra":true}', ' '.repeat(4097)]) {
    assert.ok((await fields(await post('/api/runs', input), 400)).error)
  }
  await fields(await post('/api/runs', '{"scenario":"clean"}', 'http://elsewhere.invalid'), 403)
  await fields(await get('/api/runs/run-100?after=-1'), 400)
  await fields(await get('/api/runs/run-100?after=1&after=2'), 400)
  assert.match((await fields(await get('/api/runs/run-100'), 404)).error, /unknown/i)
})

test('polling delivers only newer events and profiles reflect completed work', async (context) => {
  const { get, post } = await openDesk(context)
  const { id } = await fields(await post('/api/runs', '{"scenario":"clean"}'), 202)
  const first = await fields(await get(`/api/runs/${id}`))
  assert.equal(first.state, 'completed')
  assert.deepEqual(first.events.map(({ sequence }) => sequence), first.events.map((_, index) => index + 1))
  const last = first.events.at(-1)
  assert.ok(last)
  assert.equal(last.kind, 'terminal')
  assert.deepEqual((await fields(await get(`/api/runs/${id}?after=${last.sequence - 1}`))).events, [last])
  assert.deepEqual((await fields(await get(`/api/runs/${id}?after=${last.sequence}`))).events, [])
  assert.equal((await fields(await post(`/api/runs/${id}/stop`))).state, 'completed')
  const directory = await fields(await get('/api/profiles'))
  assert.equal(directory.profiles.find((profile) => profile.id === 'gauge')?.scores.expedited?.score, 54)
  const reset = await fields(await post('/api/reset', '{}'))
  assert.equal(reset.profiles.find((profile) => profile.id === 'gauge')?.scores.expedited?.score, 50)
  assert.match((await fields(await get(`/api/runs/${id}`), 404)).error, /expired/i)
})

test('the desk rejects overlapping starts and resets, and stop is idempotent', async (context) => {
  const { get, post } = await openDesk(context, pausedClock)
  const { id } = await fields(await post('/api/runs', '{"scenario":"clean"}'), 202)
  assert.equal((await fields(await get('/api/profiles'))).activeRunId, id)
  await fields(await post('/api/runs', '{"scenario":"reviews"}'), 409)
  await fields(await post('/api/reset'), 409)
  await fields(await post(`/api/runs/${id}/replay`), 409)
  const stopped = await fields(await post(`/api/runs/${id}/stop`))
  assert.equal(stopped.state, 'stopped')
  assert.equal(stopped.events.filter(({ kind }) => kind === 'terminal').length, 1)
  assert.deepEqual(await fields(await post(`/api/runs/${id}/stop`)), stopped)
  assert.equal((await fields(await post('/api/reset'))).activeRunId, null)
})

test('the replay route returns independent comparison data without altering the original audit', async (context) => {
  const { get, post } = await openDesk(context)
  const { id } = await fields(await post('/api/runs', '{"scenario":"clean"}'), 202)
  const route = `/api/runs/${id}`
  const before = await fields(await get(route))
  await fields(await post(`${route}/replay`, '{"checker":"spare"}'), 400)
  const { id: forkId } = await fields(await post(`${route}/replay`), 202)
  assert.notEqual(forkId, id)
  const fork = await fields(await get(`/api/runs/${forkId}?after=9`))
  assert.ok(fork.comparison)
  const { original, alternative } = fork.comparison
  assert.equal(original.discovery?.kind, 'selected')
  assert.equal(alternative.discovery?.kind, 'selected')
  assert.deepEqual([original.discovery.winner.id, alternative.discovery.winner.id], ['gauge', 'spare'])
  assert.deepEqual([original.pricing?.quote?.deltaCents, alternative.pricing?.quote?.deltaCents], [5_000, 5_000])
  assert.equal((await fields(await get('/api/profiles'))).latestCleanRunId, id)
  assert.deepEqual(await fields(await get(route)), before)
  await fields(await post(`/api/runs/${forkId}/replay`), 409)
})

test('a finished audit keeps its recorded profile scores after a later audit', async (context) => {
  const { get, post } = await openDesk(context)
  const { id } = await fields(await post('/api/runs', '{"scenario":"clean"}'), 202)
  const route = `/api/runs/${id}`
  const finished = await fields(await get(route))
  assert.equal(finished.profiles.find(({ id }) => id === 'gauge')?.scores.expedited?.score, 54)

  await fields(await post('/api/runs', '{"scenario":"clean","invoiceId":"DP-105"}'), 202)
  const liveDirectory = await fields(await get('/api/profiles'))
  assert.equal(liveDirectory.profiles.find(({ id }) => id === 'gauge')?.scores.expedited?.score, 58)

  assert.deepEqual((await fields(await get(route))).profiles, finished.profiles)
  assert.deepEqual((await fields(await post(`${route}/stop`))).profiles, finished.profiles)
})

test('challenge profiles are scoped to their run and the desk retains only 30 finished jobs', async (context) => {
  const { get, post } = await openDesk(context)
  const { id } = await fields(await post('/api/runs', '{"scenario":"impersonation"}'), 202)
  const challenge = await fields(await get(`/api/runs/${id}`))
  assert.equal(challenge.state, 'rejected')
  assert.equal(challenge.profiles.find((profile) => profile.id === 'mask')?.scores.expedited?.score, 40)
  assert.deepEqual(challenge.scoreChanges, [
    { actorId: 'mask', skill: 'expedited', before: 50, after: 40 },
    { actorId: 'gauge', skill: 'expedited', before: 50, after: 50 },
  ])
  const baseline = await fields(await get('/api/profiles'))
  assert.equal(baseline.profiles.some((profile) => profile.id === 'mask'), false)
  for (let count = 0; count < 30; count += 1) {
    await fields(await post('/api/runs', '{"scenario":"reviews"}'), 202)
  }
  assert.match((await fields(await get(`/api/runs/${id}`), 404)).error, /expired/i)
  assert.equal((await fields(await get('/api/runs/run-2'))).state, 'rejected')
})

test('only known invoices are selectable and challenges retain fixed evidence', async context => {
  const { post } = await openDesk(context)
  for (const command of [{ scenario: 'clean', invoiceId: 'DP-999' }, { scenario: 'clean', invoiceId: 1 },
    { scenario: 'bad-work', invoiceId: 'DP-105' }]) {
    await fields(await post('/api/runs', JSON.stringify(command)), 400)
  }
})

test('recovery uses the live penalty, keeps the rejection and does not reward retries twice', async context => {
  const { get, post } = await openDesk(context)
  const { id } = await fields(await post('/api/runs', '{"scenario":"bad-work"}'), 202)
  const path = '/api/runs/' + id
  const original = await fields(await get(path))
  const recovered = await fields(await post(path + '/follow-up'), 202)
  const audit = await fields(await get('/api/runs/' + recovered.id))
  assert.equal(audit.state, 'completed')
  assert.deepEqual(audit.scoreChanges.map(s => [s.actorId, s.before, s.after]), [['anchor', 35, 35], ['gauge', 50, 54]])
  assert.deepEqual(await fields(await get(path)), original)
  assert.deepEqual(await fields(await post(path + '/follow-up'), 202), recovered)
  await fields(await post('/api/runs/' + recovered.id + '/follow-up'), 409)
})

test('the farming exercise accepts the audit but denies every duplicate credit', async context => {
  const { get, post } = await openDesk(context)
  const { id } = await fields(await post('/api/runs', '{"scenario":"farming"}'), 202)
  const repeat = await fields(await post('/api/runs/' + id + '/follow-up'), 202)
  const result = await fields(await get('/api/runs/' + repeat.id))
  assert.equal(result.state, 'completed')
  assert.equal(result.scoreChanges.length, 3)
  assert.ok(result.scoreChanges.every(s => s.before === 54 && s.after === 54))
  const clean = await fields(await post('/api/runs', '{"scenario":"clean"}'), 202)
  await fields(await post('/api/runs/' + clean.id + '/follow-up'), 409)
})

test('unseen test invoices use isolated scores, preserve replay evidence and abstain on conflicting notes', async context => {
  const { get, post } = await openDesk(context)
  const trial = { service: 'standard', note: 'Routine economy delivery via terminal 8.', cents: 39_501 }
  for (const invalid of [{ service: 'air' }, { note: ' ' }, { note: 'a'.repeat(161) }, { cents: -1 },
    { cents: 1.5 }, { cents: 100_000_000 }, { tariff: {} }]) {
    await fields(await post('/api/trials', JSON.stringify({ ...trial, ...invalid })), 400)
  }
  const { id } = await fields(await post('/api/trials', JSON.stringify(trial)), 202)
  const report = await (await get('/api/runs/' + id)).json()
  assert.equal(report.result.quote.deltaCents, 4501)
  assert.equal(report.trial.note, trial.note)
  const replay = await fields(await post('/api/runs/' + id + '/replay'), 202)
  const comparison = await (await get('/api/runs/' + replay.id)).json()
  assert.deepEqual(comparison.trial, report.trial)
  assert.equal(comparison.result.quote.deltaCents, 4501)
  const conflict = await fields(await post('/api/trials', JSON.stringify({ ...trial, note: 'Urgent overnight' })), 202)
  const flagged = await (await get('/api/runs/' + conflict.id)).json()
  assert.deepEqual(flagged.result, { state: 'review', reason: 'wrong-service' })
  assert.equal(flagged.events.some((event: { kind: string }) => event.kind === 'reputation'), false)
  const live = await (await get('/api/profiles')).json()
  assert.equal(live.profiles.find((profile: { id: string }) => profile.id === 'atlas').scores.standard.score, 50)
})
