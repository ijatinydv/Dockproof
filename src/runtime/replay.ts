import { randomUUID } from 'node:crypto'
import type { DiscoveryDecision } from '../network/discovery.ts'
import type { Skill } from '../network/profiles.ts'
import type { RunEvent } from './events.ts'
import { auditPolicyVersion, createAuditSession } from './run.ts'
import type { AuditSession, AuditSessionOptions, ReplaySnapshot, RunHandle, RunSnapshot } from './run.ts'

export interface ComparisonSide {
  readonly id: string
  readonly state: RunSnapshot['state']
  readonly reason?: string
  readonly discovery?: DiscoveryDecision
  readonly pricing?: Extract<RunEvent, { kind: 'verification' }>
  readonly scores: readonly {
    readonly actorId: string
    readonly skill: Skill
    readonly before: number
    readonly after: number
  }[]
}

export function summarizeComparison(run: RunSnapshot): ComparisonSide {
  const discovery = run.events.filter((event) => event.kind === 'discovery')
    .find(({ stepId }) => stepId === 'finding-checker')
  const pricing = run.events.filter((event) => event.kind === 'verification').find(({ stepId }) => stepId === 'pricing')
  const scores = run.events.filter((event) => event.kind === 'reputation')
    .filter(({ decision }) => decision === 'applied')
    .map(({ outcome, before, after }) => ({ actorId: outcome.actorId, skill: outcome.skill, before, after }))
  return { id: run.id, state: run.state, reason: run.result?.reason, discovery: discovery?.decision, pricing, scores }
}

type ReplayStart =
  | { readonly kind: 'started'; readonly session: AuditSession; readonly handle: RunHandle }
  | { readonly kind: 'unavailable' | 'incompatible' }

export function startReplay(
  captured: ReplaySnapshot | undefined,
  options: Pick<AuditSessionOptions, 'clock' | 'createRunId'> = {},
): ReplayStart {
  if (captured === undefined) return { kind: 'unavailable' }
  if (captured.policyVersion !== auditPolicyVersion) return { kind: 'incompatible' }
  if (!captured.profiles.has(captured.originalCheckerId)) return { kind: 'unavailable' }

  const session = createAuditSession({
    ...options,
    createRunId: options.createRunId ?? (() => `replay-${randomUUID()}`),
    profiles: captured.profiles,
    startingScores: captured.scores,
    startingOutcomes: captured.outcomes,
    excludedCheckerId: captured.originalCheckerId,
    checker: captured.checker,
    pricingChallenges: captured.pricingChallenges,
  })
  return { kind: 'started', session, handle: session.start(captured.input) }
}
