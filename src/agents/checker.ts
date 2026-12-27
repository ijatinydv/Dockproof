import type { InvoiceEvidence, Service } from '../audit/invoice.ts'
import type { CheckerInput, QuoteProposal } from '../audit/quote.ts'
import type { Profile } from '../network/profiles.ts'

export function createCheckerInput(evidence: InvoiceEvidence, service: Service): CheckerInput {
  return {
    invoice: evidence.invoice,
    service,
    rate: evidence.tariff?.[service] ?? null,
    liftgateAuthorization: evidence.liftgateAuthorization,
  }
}

export function checkInvoice(checker: Profile, input: CheckerInput): QuoteProposal | undefined {
  const { invoice, service, rate, liftgateAuthorization } = input
  if (checker.status === 'disabled' || !checker.skills.includes(service)
    || !checker.allowedActions.includes('check-rate')) return
  if (rate === null || liftgateAuthorization === null) return

  const billedCents = invoice.freightLine.billedCents
  const baseCents = rate.baseCents
  const liftgateCents = liftgateAuthorization.quantity * rate.liftgateCents
  const allowedCents = baseCents + liftgateCents
  const deltaCents = billedCents - allowedCents

  return {
    invoiceId: invoice.id,
    service,
    billedCents,
    baseCents,
    liftgateCents,
    allowedCents,
    deltaCents,
    disposition: deltaCents > 0 ? 'dispute' : deltaCents === 0 ? 'clear' : 'review',
    references: {
      invoiceLine: invoice.freightLine.reference,
      rateRule: rate.reference,
      liftgateAuthorization: liftgateAuthorization.reference,
    },
  }
}
