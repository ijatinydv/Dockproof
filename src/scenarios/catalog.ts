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
      pricingChallenges: [{ senderId: mask.id, claimedActorId: 'gauge' }],
    },
    expectedState: 'rejected',
    expectedReason: 'identity-mismatch',
    scoreSubjects: [{ actorId: mask.id, skill: 'expedited' }, { actorId: 'gauge', skill: 'expedited' }],
  },
} satisfies Record<string, ScenarioDefinition>

export const scenarioKeys = Object.keys(scenarios)

export function createScenario(key: string): Scenario | undefined {
  if (!Object.hasOwn(scenarios, key)) return
  const { options, expectedState, expectedReason, scoreSubjects } = scenarios[key as keyof typeof scenarios]
  return { session: createAuditSession(options), input: dp104, expectedState, expectedReason, scoreSubjects }
}
