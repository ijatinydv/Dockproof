import assert from 'node:assert/strict'
import { setImmediate as drainImmediate } from 'node:timers/promises'
import test from 'node:test'
import { dp104 } from '../fixtures/invoices.ts'
import { checkInvoice } from '../src/agents/checker.ts'
import type { QuoteProposal } from '../src/audit/quote.ts'
import { createProfileDirectory, demoProfiles } from '../src/network/profiles.ts'
import type { ActiveStep } from '../src/runtime/events.ts'
import { createAuditSession } from '../src/runtime/run.ts'
import type { RunClock } from '../src/runtime/run.ts'

interface ManualClock {
  readonly clock: RunClock
  readonly nextPause: () => Promise<ActiveStep>
  readonly advance: () => boolean
}

function deferred<Value>(): { readonly promise: Promise<Value>; readonly resolve: (value: Value) => void } {
  let complete!: (value: Value) => void
  const promise = new Promise<Value>((resolve) => { complete = resolve })
  return { promise, resolve: complete }
}

function manualClock(): ManualClock {
  let paused = deferred<ActiveStep>()
  let release: (() => void) | undefined
  return {
    clock: {
      pause(step, signal) {
        return new Promise<void>((resolve) => {
          function finish(): void {
            signal.removeEventListener('abort', finish)
            release = undefined
            resolve()
          }
          release = finish
          signal.addEventListener('abort', finish, { once: true })
          paused.resolve(step)
        })
      },
    },
    async nextPause() {
      const step = await paused.promise
      paused = deferred<ActiveStep>()
      return step
    },
    advance() {
      if (release === undefined) return false
      release()
      return true
    },
  }
}

async function reach(clock: ManualClock, target: ActiveStep): Promise<void> {
  while (await clock.nextPause() !== target) assert.equal(clock.advance(), true)
}

const activeSteps: readonly ActiveStep[] = [
  'created', 'classifying', 'finding-checker', 'pricing', 'finding-writer', 'drafting',
]

for (const step of activeSteps) {
  test(`stop at ${step} terminates once and clears the pause without changing scores`, { timeout: 2_000 }, async () => {
    const clock = manualClock()
    const session = createAuditSession({ clock: clock.clock })
    const handle = session.start(dp104)
    await reach(clock, step)
    const before = handle.inspect()
    assert.equal(before.state, step)
    assert.equal(before.events.some((event) => event.kind === 'reputation'), false)

    const stopped = handle.stop()
    assert.deepEqual(stopped.result, { state: 'stopped', reason: 'operator-stop' })
    assert.equal(stopped.events.length, before.events.length + 1)
    assert.deepEqual(stopped.events.at(-1), {
      kind: 'terminal', stepId: step, state: 'stopped', reason: 'operator-stop',
      runId: stopped.id, sequence: stopped.events.length,
    })
    assert.equal(clock.advance(), false)
    await drainImmediate()
    assert.deepEqual(handle.stop(), stopped)
    assert.deepEqual(await handle.completion, stopped)
    assert.deepEqual(handle.inspect(), stopped)
    assert.equal(session.getReputation('piper', 'dispatch').score, 50)
    assert.equal(session.getReputation('gauge', 'expedited').score, 50)
    assert.equal(session.getReputation('folio', 'draft').score, 50)
  })
}

test('late checker work cannot add verification, contributions or rewards after stop', { timeout: 2_000 }, async () => {
  const clock = manualClock()
  const pending = deferred<QuoteProposal | undefined>()
  const invoked = deferred<QuoteProposal | undefined>()
  const session = createAuditSession({
    clock: clock.clock,
    checker(profile, input) {
      invoked.resolve(checkInvoice(profile, input))
      return pending.promise
    },
  })
  const handle = session.start(dp104)
  await reach(clock, 'pricing')
  assert.equal(clock.advance(), true)
  const proposal = await invoked.promise
  assert.ok(proposal)
  const stopped = handle.stop()
  assert.deepEqual(await handle.completion, stopped)

  pending.resolve(proposal)
  await drainImmediate()
  assert.deepEqual(handle.inspect(), stopped)
  assert.equal(stopped.events.some((event) => event.kind === 'verification'), false)
  assert.equal(session.getReputation('gauge', 'expedited').score, 50)
})

test('a session admits one active audit and permits another immediately after stop', { timeout: 2_000 }, async () => {
  const clock = manualClock()
  const session = createAuditSession({ clock: clock.clock })
  const first = session.start(dp104)
  assert.throws(() => session.start(dp104), /An audit is already active/)
  assert.equal(await clock.nextPause(), 'created')
  first.stop()

  const second = session.start(dp104)
  assert.equal(await clock.nextPause(), 'created')
  assert.notEqual(first.inspect().id, second.inspect().id)
  assert.throws(() => session.start(dp104), /An audit is already active/)
  assert.equal(second.stop().state, 'stopped')
})

for (const [excluded, reason] of [
  [['gauge', 'spare'], 'no-checker'],
  [['folio'], 'no-writer'],
] as const) {
  test(`a missing partner ends the audit with ${reason} and no rewards`, async () => {
    const profiles = createProfileDirectory([...demoProfiles.values()]
      .filter(({ id }) => !excluded.some((excludedId) => excludedId === id)))
    const session = createAuditSession({ profiles })
    const run = await session.start(dp104).completion
    assert.deepEqual(run.result, { state: 'failed', reason })
    const discovery = run.events.filter((event) => event.kind === 'discovery').at(-1)
    assert.equal(discovery?.decision.kind, 'no-match')
    assert.equal(run.events.some((event) => event.kind === 'reputation'), false)
  })
}

test('stop preserves an earlier verified penalty and discards this job’s unfinished rewards', { timeout: 2_000 }, async () => {
  const clock = manualClock()
  const session = createAuditSession({
    clock: clock.clock,
    checker(profile, input) {
      const quote = checkInvoice(profile, input)
      if (profile.id === 'gauge' && quote !== undefined) {
        return { ...quote, allowedCents: quote.billedCents, deltaCents: 0, disposition: 'clear' }
      }
      return quote
    },
  })
  const first = session.start(dp104)
  await reach(clock, 'pricing')
  assert.equal(clock.advance(), true)
  const rejected = await first.completion
  assert.deepEqual(rejected.result, { state: 'rejected', reason: 'wrong-amount' })
  const penalty = rejected.events.find((event) => event.kind === 'reputation')
  assert.deepEqual([penalty?.outcome.actorId, penalty?.before, penalty?.after], ['gauge', 50, 35])

  const second = session.start(dp104)
  await reach(clock, 'drafting')
  assert.ok(second.inspect().events.some((event) => event.kind === 'contribution' && event.actorId === 'spare'))
  assert.equal(second.stop().state, 'stopped')
  assert.equal(clock.advance(), false)
  await drainImmediate()
  assert.equal(session.getReputation('gauge', 'expedited').score, 35)
  assert.equal(session.getReputation('spare', 'expedited').score, 50)
  assert.equal(session.getReputation('piper', 'dispatch').score, 50)
})
