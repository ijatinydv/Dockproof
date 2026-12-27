import assert from 'node:assert/strict'
import test from 'node:test'
import { dp104, exactBill, missingSource, underbill } from '../fixtures/invoices.ts'
import { trainingNotes } from '../fixtures/notes.ts'
import { checkInvoice, createCheckerInput } from '../src/agents/checker.ts'
import { trainServiceClassifier } from '../src/agents/classifier.ts'
import { dispatchChecker, dispatchWriter } from '../src/agents/dispatcher.ts'
import { writeDraft } from '../src/agents/writer.ts'
import type { InvoiceEvidence, Service } from '../src/audit/invoice.ts'
import type { QuoteProposal, VerifiedQuote } from '../src/audit/quote.ts'
import { verifyDraft, verifyQuote } from '../src/audit/verify.ts'
import { discover } from '../src/network/discovery.ts'
import { demoProfiles, getProfile } from '../src/network/profiles.ts'
import { applyReputationOutcome, createReputationState } from '../src/network/reputation.ts'

test('DP-104 supplies separate invoice, service, authorization and tariff evidence', () => {
  const { invoice, serviceRecord, liftgateAuthorization, tariff } = dp104.evidence
  assert.deepEqual(invoice, {
    id: 'DP-104',
    freightLine: { reference: 'DP-104/1', billedCents: 48_000 },
  })
  assert.deepEqual(serviceRecord, { reference: 'SERVICE-104', service: 'expedited' })
  assert.deepEqual(liftgateAuthorization, { reference: 'LIFT-104', quantity: 1 })
  assert.equal(tariff?.expedited.baseCents, 40_000)
  assert.equal(tariff?.expedited.liftgateCents, 3_000)
})

test('invoice variants preserve the shipment note and represent missing evidence explicitly', () => {
  assert.equal(exactBill.evidence.invoice.freightLine.billedCents, 43_000)
  assert.equal(underbill.evidence.invoice.freightLine.billedCents, 41_000)
  assert.equal(missingSource.note, dp104.note)
  assert.equal(missingSource.evidence.serviceRecord, null)
})

const gauge = getProfile(demoProfiles, 'gauge')

function proposeQuote(evidence: InvoiceEvidence, service: Service = 'expedited'): QuoteProposal {
  const proposal = checkInvoice(getProfile(demoProfiles, 'spare'), createCheckerInput(evidence, service))
  assert.ok(proposal)
  return proposal
}

function acceptQuote(evidence: InvoiceEvidence): VerifiedQuote {
  const verification = verifyQuote(evidence, proposeQuote(evidence))
  assert.equal(verification.kind, 'verified')
  return verification.quote
}

test('Piper can select either checker for DP-104 and route a verified $50 dispute to Folio', () => {
  const dispatch = dispatchChecker(trainServiceClassifier(trainingNotes), dp104.note)
  assert.equal(dispatch.kind, 'request-checker')
  const initial = createReputationState()
  const updated = applyReputationOutcome(initial, {
    kind: 'verified-at-completion', runId: 'earlier-job', stepId: 'check',
    actorId: 'spare', skill: 'expedited',
  })
  const input = createCheckerInput(dp104.evidence, dispatch.classification.service)
  assert.equal('serviceRecord' in input, false)

  for (const [scores, expectedId] of [[initial.scores, 'gauge'], [updated.state.scores, 'spare']] as const) {
    const selection = discover(demoProfiles, scores, dispatch.request)
    assert.equal(selection.kind, 'selected')
    assert.equal(selection.winner.id, expectedId)
    const proposal = checkInvoice(getProfile(demoProfiles, selection.winner.id), input)
    const verification = verifyQuote(dp104.evidence, proposal)
    assert.equal(verification.kind, 'verified')
    assert.equal(verification.quote.allowedCents, 43_000)
    assert.equal(verification.quote.deltaCents, 5_000)

    const writerRequest = dispatchWriter(verification)
    assert.ok(writerRequest)
    const writer = discover(demoProfiles, scores, writerRequest)
    assert.equal(writer.kind, 'selected')
    assert.equal(writer.winner.id, 'folio')
    const writing = writeDraft(verification.quote)
    assert.equal(writing.kind, 'proposed')
    const draft = verifyDraft(verification.quote, writing.draft)
    assert.equal(draft.kind, 'verified')
    assert.equal(draft.draft.format, 'dispute-letter')
    assert.match(draft.draft.text, /reduce the freight charge by \$50\.00/)
    for (const reference of Object.values(verification.quote.references)) {
      assert.ok(draft.draft.text.includes(reference))
    }
  }
})

test('a liftgate tariff change updates the verified amount and draft', () => {
  const tariff = dp104.evidence.tariff
  assert.ok(tariff)
  const revisedEvidence: InvoiceEvidence = {
    ...dp104.evidence,
    tariff: { ...tariff, expedited: { ...tariff.expedited, liftgateCents: 3_500 } },
  }
  const quote = acceptQuote(revisedEvidence)
  assert.equal(quote.allowedCents, 43_500)
  assert.equal(quote.deltaCents, 4_500)
  const writing = writeDraft(quote)
  assert.equal(writing.kind, 'proposed')
  assert.match(writing.draft.text, /\$45\.00/)
})

test('an exact bill clears and an underbill yields a review without a credit request', () => {
  const exact = acceptQuote(exactBill.evidence)
  assert.equal(exact.disposition, 'clear')
  assert.equal(exact.deltaCents, 0)
  const clearance = writeDraft(exact)
  assert.equal(clearance.kind, 'proposed')
  assert.equal(clearance.draft.format, 'clear-memo')
  assert.equal(verifyDraft(exact, clearance.draft).kind, 'verified')

  const short = acceptQuote(underbill.evidence)
  assert.equal(short.disposition, 'review')
  assert.equal(short.deltaCents, -2_000)
  const review = writeDraft(short)
  assert.equal(review.kind, 'proposed')
  assert.equal(review.draft.format, 'underbill-review')
  assert.match(review.draft.text, /\$20\.00 below the authorized amount/)
  assert.doesNotMatch(review.draft.text, /reduce the freight charge/)
  assert.equal(verifyDraft(short, review.draft).kind, 'verified')
})

test('the verifier rejects a self-consistent price for the wrong service', () => {
  const wrongServiceQuote = proposeQuote(dp104.evidence, 'standard')
  const verification = verifyQuote(dp104.evidence, wrongServiceQuote)
  assert.deepEqual(verification, { kind: 'rejected', reason: 'wrong-service' })
  assert.equal(dispatchWriter(verification), undefined)
})

test('the verifier recomputes totals and rejects a false charge or disposition', () => {
  const proposal = proposeQuote(dp104.evidence)
  const wrongTotal = { ...proposal, allowedCents: 48_000, deltaCents: 0, disposition: 'clear' } as const
  assert.deepEqual(verifyQuote(dp104.evidence, wrongTotal), {
    kind: 'rejected', reason: 'wrong-amount', expectedDeltaCents: 5_000,
  })
  assert.deepEqual(
    verifyQuote(dp104.evidence, { ...proposal, baseCents: 41_000, liftgateCents: 2_000 }),
    { kind: 'rejected', reason: 'wrong-amount', expectedDeltaCents: 5_000 },
  )
  assert.deepEqual(
    verifyQuote(dp104.evidence, { ...proposal, disposition: 'review' }),
    { kind: 'rejected', reason: 'wrong-disposition' },
  )
})

test('a quote with an unsupported citation is rejected even when its amounts match', () => {
  const proposal = proposeQuote(dp104.evidence)
  for (const reference of ['invoiceLine', 'rateRule', 'liftgateAuthorization'] as const) {
    const changed = { ...proposal, references: { ...proposal.references, [reference]: 'UNKNOWN' } }
    assert.deepEqual(verifyQuote(dp104.evidence, changed), {
      kind: 'rejected', reason: 'unsupported-reference',
    })
  }
})

test('missing authoritative sources lead to review without a writer request', () => {
  const cases = [
    [missingSource.evidence, 'missing-service-record'],
    [{ ...dp104.evidence, tariff: null }, 'missing-tariff'],
    [{ ...dp104.evidence, liftgateAuthorization: null }, 'missing-authorization'],
  ] as const
  for (const [evidence, reason] of cases) {
    const proposal = checkInvoice(gauge, createCheckerInput(evidence, 'expedited'))
    const verification = verifyQuote(evidence, proposal)
    assert.deepEqual(verification, { kind: 'review', reason })
    assert.equal(dispatchWriter(verification), undefined)
  }
  assert.deepEqual(writeDraft(undefined), { kind: 'declined', reason: 'incomplete-evidence' })
})

test('a draft with an unsupported citation, altered amounts, format or text fails closed', () => {
  const quote = acceptQuote(dp104.evidence)
  const writing = writeDraft(quote)
  assert.equal(writing.kind, 'proposed')
  const { draft } = writing
  assert.deepEqual(
    verifyDraft(quote, { ...draft, references: { ...draft.references, serviceRecord: 'UNRECORDED' } }),
    { kind: 'rejected', reason: 'unsupported-reference' },
  )
  assert.deepEqual(verifyDraft(quote, { ...draft, deltaCents: 7_500 }), {
    kind: 'rejected', reason: 'wrong-amount',
  })
  assert.deepEqual(verifyDraft(quote, { ...draft, format: 'clear-memo' }), {
    kind: 'rejected', reason: 'wrong-format',
  })
  assert.deepEqual(verifyDraft(quote, { ...draft, text: draft.text.replace('$50.00', '$75.00') }), {
    kind: 'rejected', reason: 'wrong-text',
  })
})
