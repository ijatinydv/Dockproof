import type { QuoteVerification } from '../audit/verify.ts'
import type { DiscoveryRequest } from '../network/discovery.ts'
import { classifyService } from './classifier.ts'
import type { Classification, ServiceClassifier } from './classifier.ts'

export type CheckerDispatch =
  | { readonly kind: 'abstain'; readonly classification: Extract<Classification, { kind: 'abstain' }> }
  | {
    readonly kind: 'request-checker'
    readonly classification: Extract<Classification, { kind: 'classified' }>
    readonly request: DiscoveryRequest
  }

export function dispatchChecker(model: ServiceClassifier, note: string): CheckerDispatch {
  const classification = classifyService(model, note)
  if (classification.kind === 'abstain') return { kind: 'abstain', classification }

  return {
    kind: 'request-checker',
    classification,
    request: { requesterId: 'piper', skill: classification.service, requiredAction: 'check-rate' },
  }
}

export function dispatchWriter(verification: QuoteVerification): DiscoveryRequest | undefined {
  if (verification.kind !== 'verified') return
  return { requesterId: 'piper', skill: 'draft', requiredAction: 'write-draft' }
}
