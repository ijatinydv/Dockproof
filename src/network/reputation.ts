import type { Skill } from './profiles.ts'

export interface SkillReputation {
  readonly score: number
  readonly verifiedCompletions: number
}

export type ReputationScores = ReadonlyMap<string, ReadonlyMap<Skill, SkillReputation>>

export function getSkillReputation(
  scores: ReputationScores,
  actorId: string,
  skill: Skill,
): SkillReputation {
  return scores.get(actorId)?.get(skill) ?? { score: 50, verifiedCompletions: 0 }
}
