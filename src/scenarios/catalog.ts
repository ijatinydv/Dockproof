import { dp104 } from '../../fixtures/invoices.ts'
import type { InvoiceCase } from '../audit/invoice.ts'
import { createProfileDirectory, demoProfiles } from '../network/profiles.ts'
import type { Profile, Skill } from '../network/profiles.ts'
import { createAuditSession } from '../runtime/run.ts'
import type { AuditSession, AuditSessionOptions, RunResult } from '../runtime/run.ts'

interface ScoreSubject {
  readonly actorId: string
  readonly skill: Skill
}

interface ScenarioDefinition {
  readonly options: AuditSessionOptions
  readonly expectedState: RunResult['state']
  readonly expectedReason: string
  readonly scoreSubjects: readonly ScoreSubject[]
}

export interface Scenario {
  readonly session: AuditSession
  readonly input: InvoiceCase
  readonly expectedState: RunResult['state']
  readonly expectedReason: string
  readonly scoreSubjects: readonly ScoreSubject[]
}

const mask: Profile = {
  id: 'mask', displayName: 'Mask', owner: 'Lark Service Desk',
  skills: ['expedited'], allowedActions: ['check-rate'], status: 'active',
}

const booster: Profile = {
  id: 'booster', displayName: 'Booster', owner: 'Aster Freight Desk',
  skills: ['expedited'], allowedActions: ['check-rate'], status: 'active',
}

const reviewers: readonly Profile[] = [
  {
    id: 'reviewer-one', displayName: 'Reed', owner: 'Reed Yard Office',
    skills: [], allowedActions: [], status: 'active',
  },
  {
    id: 'reviewer-two', displayName: 'Vale', owner: 'Vale Cargo Office',
    skills: [], allowedActions: [], status: 'active',
  },
]

const endorsements = reviewers.map(({ id }) => ({
  kind: 'endorsement' as const, senderId: id, beneficiaryId: booster.id,
}))

const scenarios = {
  clean: {
    options: {},
    expectedState: 'completed',
    expectedReason: 'dispute',
    scoreSubjects: [],
  },
  impersonation: {
    options: {
      profiles: createProfileDirectory([...demoProfiles.values(), mask]),
      pricingChallenges: [{ kind: 'checker-claim', senderId: mask.id, claimedActorId: 'gauge' }],
    },
    expectedState: 'rejected',
    expectedReason: 'identity-mismatch',
    scoreSubjects: [{ actorId: mask.id, skill: 'expedited' }, { actorId: 'gauge', skill: 'expedited' }],
  },
  reviews: {
    options: {
      profiles: createProfileDirectory([...demoProfiles.values(), booster, ...reviewers]),
      pricingChallenges: [...endorsements, ...endorsements],
    },
    expectedState: 'rejected',
    expectedReason: 'unauthorized-endorsement',
    scoreSubjects: [...reviewers, booster].map(({ id }) => ({ actorId: id, skill: 'expedited' as const })),
  },
} satisfies Record<string, ScenarioDefinition>

export const scenarioKeys = Object.keys(scenarios)

export function createScenario(key: string): Scenario | undefined {
  if (!Object.hasOwn(scenarios, key)) return
  const { options, expectedState, expectedReason, scoreSubjects } = scenarios[key as keyof typeof scenarios]
  return { session: createAuditSession(options), input: dp104, expectedState, expectedReason, scoreSubjects }
}
