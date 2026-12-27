import type { Skill } from './profiles.ts'

export interface SkillReputation {
  readonly score: number
  readonly verifiedCompletions: number
}

export type ReputationScores = ReadonlyMap<string, ReadonlyMap<Skill, SkillReputation>>

export interface ReputationState {
  readonly scores: ReputationScores
  readonly consumedOutcomes: ReadonlySet<string>
}

interface OutcomeContext {
  readonly taskId?: string
  readonly runId: string
  readonly stepId: string
  readonly actorId: string
  readonly skill: Skill
}

type ScoredOutcome = 'verified-at-completion' | 'false-submission'
  | 'identity-misuse' | 'unauthorized-endorsement'

// The runtime authenticates the actor and validates the outcome before calling the reducer.
export type AuthenticatedOutcome = OutcomeContext & (
  | { readonly kind: ScoredOutcome }
  | { readonly kind: 'neutral'; readonly reason: 'abstention' | 'cancellation' | 'unavailable' }
)

export interface ReputationUpdate {
  readonly kind: 'applied' | 'duplicate' | 'neutral'
  readonly state: ReputationState
  readonly before: SkillReputation
  readonly after: SkillReputation
  readonly scoreChange: number
}

const scoreAdjustments: Readonly<Record<ScoredOutcome, number>> = {
  'verified-at-completion': 4,
  'false-submission': -15,
  'identity-misuse': -10,
  'unauthorized-endorsement': -10,
}

export function createReputationState(): ReputationState {
  return { scores: new Map(), consumedOutcomes: new Set() }
}

export function getSkillReputation(
  scores: ReputationScores,
  actorId: string,
  skill: Skill,
): SkillReputation {
  return scores.get(actorId)?.get(skill) ?? { score: 50, verifiedCompletions: 0 }
}

function outcomeKey(outcome: OutcomeContext & { readonly kind: ScoredOutcome }): string {
  const { kind, runId, stepId, actorId } = outcome
  if (kind === 'identity-misuse' || kind === 'unauthorized-endorsement') {
    return JSON.stringify([kind, runId, actorId])
  }
  return JSON.stringify(['assigned-step', runId, stepId])
}

export function applyReputationOutcome(
  state: ReputationState,
  outcome: AuthenticatedOutcome,
): ReputationUpdate {
  const { actorId, skill, kind } = outcome
  const before = getSkillReputation(state.scores, actorId, skill)
  if (kind === 'neutral') {
    return { kind: 'neutral', state, before, after: before, scoreChange: 0 }
  }

  const key = outcomeKey(outcome)
  const credit = outcome.kind === 'verified-at-completion' && outcome.taskId
    ? JSON.stringify(['credit', outcome.taskId, outcome.stepId]) : undefined
  if (state.consumedOutcomes.has(key) || (credit && state.consumedOutcomes.has(credit))) {
    return { kind: 'duplicate', state, before, after: before, scoreChange: 0 }
  }

  const after: SkillReputation = {
    score: Math.max(0, Math.min(100, before.score + scoreAdjustments[kind])),
    verifiedCompletions: before.verifiedCompletions + Number(kind === 'verified-at-completion'),
  }
  const actorScores = new Map(state.scores.get(actorId))
  actorScores.set(skill, after)
  const scores = new Map(state.scores)
  scores.set(actorId, actorScores)
  const consumedOutcomes = new Set(state.consumedOutcomes)
  consumedOutcomes.add(key)
  if (credit) consumedOutcomes.add(credit)

  return {
    kind: 'applied',
    state: { scores, consumedOutcomes },
    before,
    after,
    scoreChange: after.score - before.score,
  }
}
