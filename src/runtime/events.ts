import type { Classification } from '../agents/classifier.ts'
import type { VerifiedQuote } from '../audit/quote.ts'
import type { DiscoveryDecision, DiscoveryRequest } from '../network/discovery.ts'
import type { Assignment, GateDecision, ProposalClaim } from '../network/identity.ts'
import type { AuthenticatedOutcome } from '../network/reputation.ts'

export type ActiveStep = 'created' | 'classifying' | 'finding-checker' | 'pricing' | 'finding-writer' | 'drafting'
export type TerminalState = 'completed' | 'stopped' | 'rejected' | 'review' | 'failed'

interface SubmissionEvent {
  readonly kind: 'submission'
  readonly stepId: string
  readonly claim: ProposalClaim
  readonly decision: GateDecision
}

export type RunEventData = SubmissionEvent
  | { readonly kind: 'stage'; readonly stepId: ActiveStep }
  | { readonly kind: 'assignment'; readonly stepId: ActiveStep; readonly assignment: Assignment }
  | { readonly kind: 'classification'; readonly stepId: 'classifying'; readonly classification: Classification }
  | {
    readonly kind: 'discovery'
    readonly stepId: 'finding-checker' | 'finding-writer'
    readonly request: DiscoveryRequest
    readonly decision: DiscoveryDecision
  }
  | {
    readonly kind: 'verification'
    readonly stepId: 'pricing' | 'drafting'
    readonly actorId: string
    readonly decision: 'verified' | 'review' | 'rejected'
    readonly reason: string
    readonly evidenceReferences: readonly string[]
    readonly quote?: VerifiedQuote
    readonly priceComparison?: { readonly claimedDeltaCents: number; readonly expectedDeltaCents: number }
  }
  | {
    readonly kind: 'contribution'
    readonly stepId: string
    readonly actorId: string
    readonly evidenceReferences: readonly string[]
  }
  | {
    readonly kind: 'reputation'
    readonly stepId: string
    readonly decision: 'applied' | 'duplicate'
    readonly outcome: AuthenticatedOutcome
    readonly before: number
    readonly after: number
    readonly scoreChange: number
    readonly evidenceReferences: readonly string[]
  }
  | { readonly kind: 'terminal'; readonly stepId: ActiveStep; readonly state: TerminalState; readonly reason: string }

export type RunEvent = RunEventData & { readonly runId: string; readonly sequence: number }

export interface RunEventLog {
  readonly append: (event: RunEventData) => void
  readonly read: () => readonly RunEvent[]
}

export function createRunEventLog(runId: string): RunEventLog {
  const events: RunEvent[] = []
  return {
    append(event) {
      events.push({ ...structuredClone(event), runId, sequence: events.length + 1 })
    },
    read: () => structuredClone(events),
  }
}
