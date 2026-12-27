import { draftFormats, renderDraft } from '../audit/draft.ts'
import type { DraftFields, DraftProposal } from '../audit/draft.ts'
import type { VerifiedQuote } from '../audit/quote.ts'

export type DraftWriting =
  | { readonly kind: 'proposed'; readonly draft: DraftProposal }
  | { readonly kind: 'declined'; readonly reason: 'incomplete-evidence' }

export function writeDraft(quote: VerifiedQuote | undefined): DraftWriting {
  if (quote === undefined) return { kind: 'declined', reason: 'incomplete-evidence' }

  const fields: DraftFields = {
    format: draftFormats[quote.disposition],
    invoiceId: quote.invoiceId,
    billedCents: quote.billedCents,
    allowedCents: quote.allowedCents,
    deltaCents: quote.deltaCents,
    references: quote.references,
  }
  return { kind: 'proposed', draft: { ...fields, text: renderDraft(fields) } }
}
