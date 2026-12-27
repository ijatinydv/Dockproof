import type { InvoiceCase, LiftgateAuthorization, ServiceRecord, Tariff } from '../src/audit/invoice.ts'

const tariff: Tariff = {
  standard: { reference: 'RATE-STD-01', baseCents: 32_000, liftgateCents: 3_000 },
  expedited: { reference: 'RATE-EXP-01', baseCents: 40_000, liftgateCents: 3_000 },
}

const serviceRecord: ServiceRecord = { reference: 'SERVICE-104', service: 'expedited' }
const liftgateAuthorization: LiftgateAuthorization = { reference: 'LIFT-104', quantity: 1 }

function shipmentInvoice(id: string, billedCents: number): InvoiceCase {
  return {
    note: 'Urgent priority delivery. Liftgate requested at the dock.',
    evidence: {
      invoice: { id, freightLine: { reference: `${id}/1`, billedCents } },
      serviceRecord,
      liftgateAuthorization,
      tariff,
    },
  }
}

export const dp104 = shipmentInvoice('DP-104', 48_000)
export const exactBill = shipmentInvoice('DP-105', 43_000)
export const underbill = shipmentInvoice('DP-106', 41_000)

const partialInvoice = shipmentInvoice('DP-107', 48_000)
export const missingSource: InvoiceCase = {
  ...partialInvoice,
  evidence: { ...partialInvoice.evidence, serviceRecord: null },
}

export const invoices = [dp104, exactBill, underbill, missingSource] as const
