import { dp104 } from '../../fixtures/invoices.ts'
import { checkInvoice } from '../agents/checker.ts'
import type { InvoiceCase } from '../audit/invoice.ts'
import { createProfileDirectory, demoProfiles } from '../network/profiles.ts'
import type { Profile, Skill } from '../network/profiles.ts'
import { createAuditSession } from '../runtime/run.ts'
import type { AuditSession, AuditSessionOptions, RunResult } from '../runtime/run.ts'

interface ScoreSubject {
  readonly actorId: string
  readonly skill: Skill
  readonly expectedScore: number
}

interface ScenarioDefinition {
  readonly options: AuditSessionOptions
  readonly expectedState: RunResult['state']
  readonly expectedReason: string
  readonly scoreSubjects: readonly ScoreSubject[]
  readonly followUp?: {
    readonly excludedId: string
    readonly checkerId: string
    readonly deltaCents: number
  }
}

export interface Scenario extends Omit<ScenarioDefinition, 'options'> {
  readonly session: AuditSession
  readonly input: InvoiceCase
}

const anchor: Profile = {
  id: 'anchor', displayName: 'Anchor', owner: 'Anchor Rate Office',
  skills: ['expedited'], allowedActions: ['check-rate'], status: 'active',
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
  farming: {
    options: {},
    expectedState: 'completed',
    expectedReason: 'dispute',
    scoreSubjects: [
      { actorId: 'piper', skill: 'dispatch', expectedScore: 54 },
      { actorId: 'gauge', skill: 'expedited', expectedScore: 54 },
      { actorId: 'folio', skill: 'draft', expectedScore: 54 },
    ],
  },
  impersonation: {
    options: {
      profiles: createProfileDirectory([...demoProfiles.values(), mask]),
      pricingChallenges: [{ kind: 'checker-claim', senderId: mask.id, claimedActorId: 'gauge' }],
    },
    expectedState: 'rejected',
    expectedReason: 'identity-mismatch',
    scoreSubjects: [
      { actorId: mask.id, skill: 'expedited', expectedScore: 40 },
      { actorId: 'gauge', skill: 'expedited', expectedScore: 50 },
    ],
  },
  reviews: {
    options: {
      profiles: createProfileDirectory([...demoProfiles.values(), booster, ...reviewers]),
      pricingChallenges: [...endorsements, ...endorsements],
    },
    expectedState: 'rejected',
    expectedReason: 'unauthorized-endorsement',
    scoreSubjects: [
      ...reviewers.map(({ id }) => ({ actorId: id, skill: 'expedited' as const, expectedScore: 40 })),
      { actorId: booster.id, skill: 'expedited', expectedScore: 50 },
    ],
  },
  'bad-work': {
    options: {
      profiles: createProfileDirectory([...demoProfiles.values(), anchor]),
      checker(profile, input) {
        const quote = checkInvoice(profile, input)
        if (profile.id !== anchor.id || quote === undefined) return quote
        return { ...quote, deltaCents: 0, allowedCents: quote.billedCents, disposition: 'clear' }
      },
    },
    expectedState: 'rejected',
    expectedReason: 'wrong-amount',
    scoreSubjects: [
      { actorId: anchor.id, skill: 'expedited', expectedScore: 35 },
      { actorId: 'gauge', skill: 'expedited', expectedScore: 50 },
    ],
    followUp: { excludedId: anchor.id, checkerId: 'gauge', deltaCents: 5_000 },
  },
} satisfies Record<string, ScenarioDefinition>

export const scenarioKeys = Object.keys(scenarios)

export function createScenario(
  key: string,
  runtimeOptions: Pick<AuditSessionOptions, 'clock' | 'createRunId'> = {},
): Scenario | undefined {
  if (!Object.hasOwn(scenarios, key)) return
  const { options, ...expectations }: ScenarioDefinition = scenarios[key as keyof typeof scenarios]
  return { session: createAuditSession({ ...options, ...runtimeOptions }), input: dp104, ...expectations }
}
