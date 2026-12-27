import { getProfile } from './profiles.ts'
import type { Action, Profile, ProfileDirectory, Skill } from './profiles.ts'
import { getSkillReputation } from './reputation.ts'
import type { ReputationScores, SkillReputation } from './reputation.ts'

export interface DiscoveryRequest {
  readonly requesterId: string
  readonly skill: Skill
  readonly requiredAction: Action
}

export interface Candidate extends SkillReputation {
  readonly id: string
}

export type ExclusionReason =
  | 'disabled' | 'self' | 'same-owner' | 'wrong-skill' | 'permission-denied' | 'below-floor'
  | 'original-checker'

interface Exclusion extends Candidate {
  readonly reason: ExclusionReason
}

interface DecisionDetails {
  readonly minimumScore: number
  readonly candidates: readonly Candidate[]
  readonly exclusions: readonly Exclusion[]
}

export type DiscoveryDecision = DecisionDetails & (
  | { readonly kind: 'selected'; readonly winner: Candidate }
  | { readonly kind: 'no-match' }
)

const minimumScore = 40

function exclusionReason(
  profile: Profile,
  requester: Profile,
  request: DiscoveryRequest,
  score: number,
): ExclusionReason | undefined {
  if (profile.status === 'disabled') return 'disabled'
  if (profile.id === requester.id) return 'self'
  if (profile.owner === requester.owner) return 'same-owner'
  if (!profile.skills.includes(request.skill)) return 'wrong-skill'
  if (!profile.allowedActions.includes(request.requiredAction)) return 'permission-denied'
  if (score < minimumScore) return 'below-floor'
}

function compareCandidates(first: Candidate, second: Candidate): number {
  const rank = second.score - first.score || second.verifiedCompletions - first.verifiedCompletions
  if (rank !== 0 || first.id === second.id) return rank
  return first.id < second.id ? -1 : 1
}

export function discover(
  directory: ProfileDirectory,
  scores: ReputationScores,
  request: DiscoveryRequest,
  excludedCheckerId?: string,
): DiscoveryDecision {
  const requester = getProfile(directory, request.requesterId)
  const candidates: Candidate[] = []
  const exclusions: Exclusion[] = []

  for (const profile of directory.values()) {
    const trust = getSkillReputation(scores, profile.id, request.skill)
    const candidate = { id: profile.id, ...trust }
    const reason = profile.id === excludedCheckerId ? 'original-checker'
      : exclusionReason(profile, requester, request, trust.score)
    if (reason === undefined) {
      candidates.push(candidate)
    } else {
      exclusions.push({ ...candidate, reason })
    }
  }

  candidates.sort(compareCandidates)
  const winner = candidates[0]
  return winner === undefined
    ? { kind: 'no-match', minimumScore, candidates, exclusions }
    : { kind: 'selected', minimumScore, winner, candidates, exclusions }
}
