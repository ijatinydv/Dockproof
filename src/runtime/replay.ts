import { randomUUID } from 'node:crypto'
import { auditPolicyVersion, createAuditSession } from './run.ts'
import type { AuditSession, AuditSessionOptions, ReplaySnapshot, RunHandle } from './run.ts'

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
    excludedCheckerId: captured.originalCheckerId,
    checker: captured.checker,
    pricingChallenges: captured.pricingChallenges,
  })
  return { kind: 'started', session, handle: session.start(captured.input) }
}
