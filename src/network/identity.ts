import { getProfile } from './profiles.ts'
import type { Action, Profile, ProfileDirectory, Skill } from './profiles.ts'

export interface Assignment {
  readonly runId: string
  readonly stepId: string
  readonly actorId: string
  readonly action: Action
  readonly skill: Skill
}

export interface Proposal<Payload> {
  readonly claim: ProposalClaim
  readonly payload: Payload
}

export type ProposalClaim = Assignment | (Omit<Assignment, 'action'> & {
  readonly action: 'endorse'
  readonly beneficiaryId: string
})

type RejectionReason = 'inactive-assignment' | 'already-consumed' | 'identity-mismatch'
  | 'wrong-run' | 'wrong-step' | 'wrong-assignee' | 'wrong-scope' | 'permission-denied' | 'unauthorized-endorsement'

export type GateDecision =
  | { readonly kind: 'accepted'; readonly authenticatedActorId: string }
  | {
    readonly kind: 'rejected'
    readonly authenticatedActorId: string
    readonly reason: RejectionReason
  }

export type Submission<Payload> =
  | { readonly kind: 'accepted'; readonly payload: Payload }
  | Extract<GateDecision, { kind: 'rejected' }>

export type ProposalSender = <Payload>(proposal: Proposal<Payload>) => Submission<Payload>

function checkClaim(principal: Profile, assignment: Assignment, claim: ProposalClaim): RejectionReason | undefined {
  if (claim.actorId !== principal.id) return 'identity-mismatch'
  if (claim.runId !== assignment.runId) return 'wrong-run'
  if (claim.stepId !== assignment.stepId) return 'wrong-step'
  if (claim.action === 'endorse') return claim.skill === assignment.skill ? 'unauthorized-endorsement' : 'wrong-scope'
  if (principal.id !== assignment.actorId) return 'wrong-assignee'
  if (claim.action !== assignment.action || claim.skill !== assignment.skill) return 'wrong-scope'
  if (principal.status !== 'active' || !principal.allowedActions.includes(claim.action)
    || !principal.skills.includes(claim.skill)) return 'permission-denied'
}

export function openAssignment(
  directory: ProfileDirectory,
  assignment: Assignment,
  isCurrent: () => boolean,
  recordDecision: (claim: ProposalClaim, decision: GateDecision) => void,
): (principalId: string) => ProposalSender {
  let consumed = false

  return (principalId) => {
    const principal = getProfile(directory, principalId)
    return <Payload>(proposal: Proposal<Payload>): Submission<Payload> => {
      const authenticatedActorId = principal.id
      if (!isCurrent()) return { kind: 'rejected', authenticatedActorId, reason: 'inactive-assignment' }

      const reason = consumed ? 'already-consumed' : checkClaim(principal, assignment, proposal.claim)
      if (reason !== undefined) {
        const decision = { kind: 'rejected', authenticatedActorId, reason } as const
        recordDecision(proposal.claim, decision)
        return decision
      }
      consumed = true
      recordDecision(proposal.claim, { kind: 'accepted', authenticatedActorId })
      return { kind: 'accepted', payload: proposal.payload }
    }
  }
}
