import type { InvoiceCase, ServiceRecord, Tariff } from '../src/audit/invoice.ts'

const tariff: Tariff = {
  standard: { reference: 'RATE-STD-01', baseCents: 32_000, liftgateCents: 3_000 },
  expedited: { reference: 'RATE-EXP-01', baseCents: 40_000, liftgateCents: 3_000 },
}

export function shipmentInvoice(id: string, billedCents: number, service: ServiceRecord['service'] = 'expedited',
  note = 'Urgent priority delivery. Liftgate requested at the dock.'): InvoiceCase {
  const suffix = id.slice(3)
  return {
    note,
    evidence: {
      invoice: { id, freightLine: { reference: `${id}/1`, billedCents } },
      serviceRecord: { reference: `SERVICE-${suffix}`, service },
      liftgateAuthorization: { reference: `LIFT-${suffix}`, quantity: 1 },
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

export const standardBill = shipmentInvoice('DP-108', 38_000, 'standard', 'Routine economy delivery with a liftgate.')
export const ambiguousBill = shipmentInvoice('DP-109', 46_000, 'expedited', 'Routine, express or rush? Confirm before dispatch.')

export const invoices = [dp104, exactBill, underbill, missingSource, standardBill, ambiguousBill] as const
