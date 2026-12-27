import assert from 'node:assert/strict'
import test from 'node:test'
import { dp104, exactBill, invoices, missingSource, underbill } from '../fixtures/invoices.ts'
import { checkInvoice } from '../src/agents/checker.ts'
import { createAuditSession } from '../src/runtime/run.ts'

test('a clean audit gates both discovery requests, verifies the draft and rewards three actors once', async () => {
  const session = createAuditSession()
  const run = await session.start(dp104).completion
  assert.equal(run.result?.state, 'completed')
  assert.equal(run.result.quote.deltaCents, 5_000)
  assert.match(run.result.draft.text, /\$50\.00/)
  assert.match(run.result.draft.text, /DP-104\/1.*\nService record SERVICE-104/)

  const submissions = run.events.filter((event) => event.kind === 'submission')
  assert.deepEqual(submissions.map((event) => [event.stepId, event.decision.authenticatedActorId, event.decision.kind]), [
    ['classifying', 'piper', 'accepted'],
    ['pricing', 'gauge', 'accepted'],
    ['finding-writer', 'piper', 'accepted'],
    ['drafting', 'folio', 'accepted'],
  ])
  const search = run.events.filter((event) => event.kind === 'discovery')
  assert.deepEqual(search.map((event) => event.request.requiredAction), ['check-rate', 'write-draft'])
  assert.deepEqual(search[0]?.decision.candidates.map(({ id }) => id), ['gauge', 'spare'])
  assert.ok(search[0]?.decision.exclusions.some(({ id, reason }) => id === 'piper' && reason === 'self'))

  const rewards = run.events.filter((event) => event.kind === 'reputation')
  assert.deepEqual(rewards.map(({ outcome, before, after }) => [outcome.actorId, outcome.skill, before, after]), [
    ['piper', 'dispatch', 50, 54], ['gauge', 'expedited', 50, 54], ['folio', 'draft', 50, 54],
  ])
  assert.equal(run.events.filter((event) => event.kind === 'terminal').length, 1)
  assert.equal(run.events.at(-1)?.kind, 'terminal')
  assert.deepEqual(run.events.map((event) => event.sequence), run.events.map((_, index) => index + 1))
  assert.deepEqual(session.getReputation('gauge', 'standard'), { score: 50, verifiedCompletions: 0 })
})

test('a distinct invoice sees the session scores and earns its own rewards', async () => {
  const session = createAuditSession()
  await session.start(dp104).completion
  const second = await session.start(exactBill).completion
  const selection = second.events.find((event) => event.kind === 'discovery')
  assert.equal(selection?.decision.kind, 'selected')
  assert.equal(selection.decision.winner.score, 54)
  assert.deepEqual(session.getReputation('gauge', 'expedited'), { score: 58, verifiedCompletions: 2 })
})

test('missing sources and underbilling go to review without completion rewards', async () => {
  const session = createAuditSession()
  const missing = await session.start(missingSource).completion
  assert.deepEqual(missing.result, { state: 'review', reason: 'missing-service-record' })
  assert.equal(missing.events.some((event) => event.kind === 'stage' && event.stepId === 'finding-writer'), false)

  const short = await session.start(underbill).completion
  assert.equal(short.result?.state, 'review')
  assert.equal(short.result.draft?.format, 'underbill-review')
  assert.equal(short.events.some((event) => event.kind === 'reputation'), false)
  assert.equal(session.getReputation('gauge', 'expedited').score, 50)
})

test('a checker changing its local rate cannot change the verifier or replay evidence', async () => {
  const session = createAuditSession({
    checker(profile, input) {
      Object.assign(input.rate!, { baseCents: 45_000 })
      Object.assign(profile, { displayName: 'Changed' })
      return checkInvoice(profile, input)
    },
  })
  const job = session.start(dp104)
  const report = await job.completion
  assert.deepEqual(report.result, { state: 'rejected', reason: 'wrong-amount' })
  const snapshot = job.captureReplay()
  assert.equal(snapshot?.input.evidence.tariff?.expedited.baseCents, 40_000)
  assert.equal(snapshot?.profiles.get('gauge')?.displayName, 'Gauge')
  assert.equal(session.getReputation('gauge', 'expedited').score, 35)
})

test('thirteen runs of the same invoice produce one credit per contribution', async () => {
  const session = createAuditSession()
  await session.start(dp104).completion
  for (let i = 0; i < 12; i++) {
    const report = await session.start(structuredClone(dp104)).completion
    assert.equal(report.state, 'completed')
    assert.deepEqual(report.events.filter(e => e.kind === 'reputation').map(e => e.decision),
      ['duplicate', 'duplicate', 'duplicate'])
  }
  assert.deepEqual(session.getReputation('gauge', 'expedited'), { score: 54, verifiedCompletions: 1 })
})

test('the inbox dispatches by note and stops before pricing ambiguous freight', async () => {
  const session = createAuditSession()
  const actual = []
  for (const invoice of invoices) {
    const run = await session.start(invoice).completion
    const selection = run.events.find(e => e.kind === 'discovery')?.decision
    actual.push([run.invoiceId, selection?.kind === 'selected' ? selection.winner.id : null, run.result?.reason])
  }
  assert.deepEqual(actual, [
    ['DP-104', 'gauge', 'dispute'], ['DP-105', 'gauge', 'clear'], ['DP-106', 'gauge', 'underbilled'],
    ['DP-107', 'gauge', 'missing-service-record'], ['DP-108', 'atlas', 'dispute'], ['DP-109', null, 'near-tie'],
  ])
})
