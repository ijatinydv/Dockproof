export type Service = 'standard' | 'expedited'

export interface FreightInvoice {
  readonly id: string
  readonly freightLine: {
    readonly reference: string
    readonly billedCents: number
  }
}

export interface ServiceRecord {
  readonly reference: string
  readonly service: Service
}

export interface LiftgateAuthorization {
  readonly reference: string
  readonly quantity: number
}

export interface RateRule {
  readonly reference: string
  readonly baseCents: number
  readonly liftgateCents: number
}

export type Tariff = Readonly<Record<Service, RateRule>>

export interface InvoiceEvidence {
  readonly invoice: FreightInvoice
  readonly serviceRecord: ServiceRecord | null
  readonly liftgateAuthorization: LiftgateAuthorization | null
  readonly tariff: Tariff | null
}

export interface InvoiceCase {
  readonly note: string
  readonly evidence: InvoiceEvidence
}
