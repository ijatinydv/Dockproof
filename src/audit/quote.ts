import type { FreightInvoice, LiftgateAuthorization, RateRule, Service } from './invoice.ts'

export interface CheckerInput {
  readonly invoice: FreightInvoice
  readonly service: Service
  readonly rate: RateRule | null
  readonly liftgateAuthorization: LiftgateAuthorization | null
}

export type Disposition = 'dispute' | 'clear' | 'review'

interface QuoteReferences {
  readonly invoiceLine: string
  readonly rateRule: string
  readonly liftgateAuthorization: string
}

export interface QuoteProposal {
  readonly invoiceId: string
  readonly service: Service
  readonly billedCents: number
  readonly baseCents: number
  readonly liftgateCents: number
  readonly allowedCents: number
  readonly deltaCents: number
  readonly disposition: Disposition
  readonly references: QuoteReferences
}

export interface VerifiedQuote extends QuoteProposal {
  readonly references: QuoteReferences & { readonly serviceRecord: string }
}
