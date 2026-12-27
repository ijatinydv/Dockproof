import type { Disposition, VerifiedQuote } from './quote.ts'

export type DraftFormat = 'dispute-letter' | 'clear-memo' | 'underbill-review'

export const draftFormats: Readonly<Record<Disposition, DraftFormat>> = {
  dispute: 'dispute-letter',
  clear: 'clear-memo',
  review: 'underbill-review',
}

export interface DraftFields {
  readonly format: DraftFormat
  readonly invoiceId: string
  readonly billedCents: number
  readonly allowedCents: number
  readonly deltaCents: number
  readonly references: VerifiedQuote['references']
}

export interface DraftProposal extends DraftFields {
  readonly text: string
}

function usd(cents: number): string {
  const amount = Math.abs(cents)
  const dollars = Math.trunc(amount / 100).toLocaleString('en-US')
  const change = String(amount % 100).padStart(2, '0')
  return `$${dollars}.${change}`
}

export function renderDraft(fields: DraftFields): string {
  const { format, invoiceId, billedCents, allowedCents, deltaCents, references } = fields
  const heading = {
    'dispute-letter': `Dispute for freight invoice ${invoiceId}`,
    'clear-memo': `Clearance for freight invoice ${invoiceId}`,
    'underbill-review': `Underbilling review for freight invoice ${invoiceId}`,
  }
  const conclusion = {
    'dispute-letter': `Please reduce the freight charge by ${usd(deltaCents)}.`,
    'clear-memo': 'The billed charge matches the authorized amount.',
    'underbill-review': `The bill is ${usd(deltaCents)} below the authorized amount. Review the charge.`,
  }
  return [
    heading[format],
    '',
    `The invoice bills ${usd(billedCents)}. The authorized charge is ${usd(allowedCents)}.`,
    conclusion[format],
    '',
    `Invoice line ${references.invoiceLine}`,
    `Service record ${references.serviceRecord}`,
    `Rate rule ${references.rateRule}`,
    `Liftgate authorization ${references.liftgateAuthorization}`,
  ].join('\n')
}
