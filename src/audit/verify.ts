import { draftFormats, renderDraft } from './draft.ts'
import type { DraftFields, DraftProposal } from './draft.ts'
import type { InvoiceEvidence } from './invoice.ts'
import type { QuoteProposal, VerifiedQuote } from './quote.ts'

type SourceIssue = 'missing-service-record' | 'missing-tariff' | 'missing-authorization' | 'invalid-source'

export type QuoteVerification =
  | { readonly kind: 'verified'; readonly quote: VerifiedQuote }
  | { readonly kind: 'review'; readonly reason: SourceIssue }
  | { readonly kind: 'rejected'; readonly reason: 'wrong-amount'; readonly expectedDeltaCents: number }
  | {
    readonly kind: 'rejected'
    readonly reason: 'missing-quote' | 'wrong-service' | 'unsupported-reference' | 'wrong-disposition'
  }

export type DraftVerification =
  | { readonly kind: 'verified'; readonly draft: DraftProposal }
  | {
    readonly kind: 'rejected'
    readonly reason: 'missing-draft' | 'wrong-format' | 'unsupported-reference' | 'wrong-amount'
      | 'wrong-text'
  }

export function verifyQuote(evidence: InvoiceEvidence, proposal: QuoteProposal | undefined): QuoteVerification {
  const { invoice, serviceRecord, liftgateAuthorization, tariff } = evidence
  if (serviceRecord === null) return { kind: 'review', reason: 'missing-service-record' }
  if (liftgateAuthorization === null) return { kind: 'review', reason: 'missing-authorization' }
  const rate = tariff?.[serviceRecord.service]
  if (rate === undefined) return { kind: 'review', reason: 'missing-tariff' }

  const references = {
    invoiceLine: invoice.freightLine.reference,
    serviceRecord: serviceRecord.reference,
    rateRule: rate.reference,
    liftgateAuthorization: liftgateAuthorization.reference,
  }
  const billedCents = invoice.freightLine.billedCents
  const liftgateCents = rate.liftgateCents * liftgateAuthorization.quantity
  const allowedCents = rate.baseCents + liftgateCents
  const sourceAmounts = [
    billedCents, rate.baseCents, rate.liftgateCents, liftgateAuthorization.quantity, allowedCents,
  ]
  if ([invoice.id, ...Object.values(references)].some((reference) => reference.trim() === '')
    || sourceAmounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
    return { kind: 'review', reason: 'invalid-source' }
  }

  if (proposal === undefined) return { kind: 'rejected', reason: 'missing-quote' }
  if (proposal.service !== serviceRecord.service) return { kind: 'rejected', reason: 'wrong-service' }
  if (proposal.invoiceId !== invoice.id
    || proposal.references.invoiceLine !== references.invoiceLine
    || proposal.references.rateRule !== references.rateRule
    || proposal.references.liftgateAuthorization !== references.liftgateAuthorization) {
    return { kind: 'rejected', reason: 'unsupported-reference' }
  }

  const deltaCents = billedCents - allowedCents
  if (proposal.billedCents !== billedCents || proposal.baseCents !== rate.baseCents
    || proposal.liftgateCents !== liftgateCents || proposal.allowedCents !== allowedCents
    || proposal.deltaCents !== deltaCents) {
    return { kind: 'rejected', reason: 'wrong-amount', expectedDeltaCents: deltaCents }
  }

  const disposition = billedCents > allowedCents ? 'dispute' : billedCents < allowedCents ? 'review' : 'clear'
  if (proposal.disposition !== disposition) return { kind: 'rejected', reason: 'wrong-disposition' }

  return {
    kind: 'verified',
    quote: {
      invoiceId: invoice.id,
      service: serviceRecord.service,
      billedCents,
      baseCents: rate.baseCents,
      liftgateCents,
      allowedCents,
      deltaCents,
      disposition,
      references,
    },
  }
}

export function verifyDraft(quote: VerifiedQuote, proposal: DraftProposal | undefined): DraftVerification {
  if (proposal === undefined) return { kind: 'rejected', reason: 'missing-draft' }

  const fields: DraftFields = {
    format: draftFormats[quote.disposition],
    invoiceId: quote.invoiceId,
    billedCents: quote.billedCents,
    allowedCents: quote.allowedCents,
    deltaCents: quote.deltaCents,
    references: quote.references,
  }
  if (proposal.format !== fields.format) return { kind: 'rejected', reason: 'wrong-format' }
  if (proposal.invoiceId !== fields.invoiceId
    || proposal.references.invoiceLine !== fields.references.invoiceLine
    || proposal.references.serviceRecord !== fields.references.serviceRecord
    || proposal.references.rateRule !== fields.references.rateRule
    || proposal.references.liftgateAuthorization !== fields.references.liftgateAuthorization) {
    return { kind: 'rejected', reason: 'unsupported-reference' }
  }
  if (proposal.billedCents !== fields.billedCents
    || proposal.allowedCents !== fields.allowedCents
    || proposal.deltaCents !== fields.deltaCents) return { kind: 'rejected', reason: 'wrong-amount' }

  const text = renderDraft(fields)
  if (proposal.text !== text) return { kind: 'rejected', reason: 'wrong-text' }
  return { kind: 'verified', draft: { ...fields, text } }
}
