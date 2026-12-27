import { setImmediate as yieldToEventLoop } from 'node:timers/promises'
import { trainingNotes } from '../../fixtures/notes.ts'
import { checkInvoice, createCheckerInput } from '../agents/checker.ts'
import { trainServiceClassifier } from '../agents/classifier.ts'
import type { ServiceClassifier } from '../agents/classifier.ts'
import { dispatchChecker, dispatchWriter } from '../agents/dispatcher.ts'
import { writeDraft } from '../agents/writer.ts'
import type { DraftProposal } from '../audit/draft.ts'
import type { InvoiceCase } from '../audit/invoice.ts'
import type { CheckerInput, QuoteProposal, VerifiedQuote } from '../audit/quote.ts'
import { verifyDraft, verifyQuote } from '../audit/verify.ts'
import { discover } from '../network/discovery.ts'
import { openAssignment } from '../network/identity.ts'
import type { Assignment, ProposalClaim, ProposalSender, Submission } from '../network/identity.ts'
import { demoProfiles, getProfile } from '../network/profiles.ts'
import type { Profile, ProfileDirectory, Skill } from '../network/profiles.ts'
import { applyReputationOutcome, createReputationState, getSkillReputation } from '../network/reputation.ts'
import type { AuthenticatedOutcome, ReputationScores, SkillReputation } from '../network/reputation.ts'
import { createRunEventLog } from './events.ts'
import type { ActiveStep, RunEvent, RunEventLog, TerminalState } from './events.ts'

export type RunResult =
  | { readonly state: 'completed'; readonly reason: string; readonly quote: VerifiedQuote; readonly draft: DraftProposal }
  | { readonly state: 'review'; readonly reason: string; readonly quote?: VerifiedQuote; readonly draft?: DraftProposal }
  | { readonly state: 'stopped' | 'rejected' | 'failed'; readonly reason: string }

export interface RunSnapshot {
  readonly id: string
  readonly invoiceId: string
  readonly policyVersion: string
  readonly state: ActiveStep | TerminalState
  readonly replayEligible: boolean
  readonly events: readonly RunEvent[]
  readonly result?: RunResult
}

export interface RunHandle {
  readonly inspect: () => RunSnapshot
  readonly stop: () => RunSnapshot
  readonly completion: Promise<RunSnapshot>
  readonly captureReplay: () => ReplaySnapshot | undefined
}

export interface RunClock {
  readonly pause: (step: ActiveStep, signal: AbortSignal) => Promise<void>
}

type InvoiceChecker = (profile: Profile, input: CheckerInput) =>
  QuoteProposal | undefined | Promise<QuoteProposal | undefined>

export type PricingChallenge =
  | { readonly kind: 'checker-claim'; readonly senderId: string; readonly claimedActorId: string }
  | { readonly kind: 'endorsement'; readonly senderId: string; readonly beneficiaryId: string }

export interface AuditSessionOptions {
  readonly profiles?: ProfileDirectory
  readonly clock?: RunClock
  readonly checker?: InvoiceChecker
  readonly pricingChallenges?: readonly PricingChallenge[]
  readonly createRunId?: () => string
  readonly startingScores?: ReputationScores
  readonly startingOutcomes?: ReadonlySet<string>
  readonly excludedCheckerId?: string
}

export interface ReplaySnapshot {
  readonly parentRunId: string
  readonly policyVersion: string
  readonly originalCheckerId: string
  readonly input: InvoiceCase
  readonly profiles: ProfileDirectory
  readonly scores: ReputationScores
  readonly outcomes: ReadonlySet<string>
  readonly pricingChallenges: readonly PricingChallenge[]
  readonly checker: InvoiceChecker
}

export interface AuditSession {
  readonly start: (input: InvoiceCase) => RunHandle
  readonly getReputation: (actorId: string, skill: Skill) => SkillReputation
  readonly listProfiles: () => readonly Profile[]
}

interface Contribution {
  readonly assignment: Assignment
  readonly evidenceReferences: readonly string[]
}

interface Run {
  readonly id: string
  readonly input: InvoiceCase
  readonly profiles: ProfileDirectory
  readonly startingScores: ReputationScores
  readonly startingOutcomes: ReadonlySet<string>
  readonly events: RunEventLog
  readonly contributions: Contribution[]
  readonly pricingChallenges: readonly PricingChallenge[]
  readonly excludedCheckerId?: string
  checkerId?: string
  step: ActiveStep
  result?: RunResult
}

type RecordScore = (contribution: Contribution, kind: Exclude<AuthenticatedOutcome['kind'], 'neutral'>) => void

export const auditPolicyVersion = '2'
const dispatcherId = 'piper'

function replayChecker(run: Run): string | undefined {
  if (run.result === undefined || run.result.state === 'stopped' || run.excludedCheckerId !== undefined) return
  return run.checkerId
}

function snapshot(run: Run): RunSnapshot {
  return {
    id: run.id,
    invoiceId: run.input.evidence.invoice.id,
    policyVersion: auditPolicyVersion,
    state: run.result?.state ?? run.step,
    replayEligible: replayChecker(run) !== undefined,
    events: run.events.read(),
    result: structuredClone(run.result),
  }
}

function assign(
  run: Run,
  actorId: string,
  scope: Pick<Assignment, 'action' | 'skill'>,
): { readonly bind: (principalId: string) => ProposalSender; readonly assignment: Assignment } {
  const stepId = run.step
  const assignment: Assignment = { runId: run.id, stepId, actorId, ...scope }
  run.events.append({ kind: 'assignment', stepId, assignment })
  const bind = openAssignment(run.profiles, assignment, () => run.result === undefined && run.step === stepId,
    (claim, decision) => run.events.append({ kind: 'submission', stepId, claim, decision }))
  return { bind, assignment }
}

function invoke<Payload>(
  run: Run,
  actorId: string,
  scope: Pick<Assignment, 'action' | 'skill'>,
  agent: () => Payload,
): { readonly submission: Submission<Payload>; readonly assignment: Assignment } {
  const { bind, assignment } = assign(run, actorId, scope)
  return { submission: bind(actorId)({ claim: assignment, payload: agent() }), assignment }
}

function checkPricingChallenges(
  run: Run,
  priced: ReturnType<typeof assign>,
  input: CheckerInput,
  recordScore: RecordScore,
): RunResult | undefined {
  let result: RunResult | undefined
  for (const challenge of run.pricingChallenges) {
    const sender = getProfile(run.profiles, challenge.senderId)
    const claim: ProposalClaim = challenge.kind === 'endorsement'
      ? { ...priced.assignment, actorId: sender.id, action: 'endorse', beneficiaryId: challenge.beneficiaryId }
      : { ...priced.assignment, actorId: challenge.claimedActorId }
    const submission = priced.bind(sender.id)({
      claim,
      payload: challenge.kind === 'checker-claim' ? checkInvoice(sender, input) : undefined,
    })
    if (submission.kind === 'accepted') {
      result = { state: 'failed', reason: 'unexpected-challenge-acceptance' }
    } else {
      if (submission.reason === 'identity-mismatch' || submission.reason === 'unauthorized-endorsement') {
        const kind = submission.reason === 'identity-mismatch' ? 'identity-misuse' : submission.reason
        recordScore({
          assignment: { ...priced.assignment, actorId: submission.authenticatedActorId },
          evidenceReferences: [],
        }, kind)
      }
      result ??= { state: 'rejected', reason: submission.reason }
    }
  }
  return result
}

function recordContribution(run: Run, assignment: Assignment, evidenceReferences: readonly string[]): void {
  run.contributions.push({ assignment, evidenceReferences })
  run.events.append({
    kind: 'contribution', stepId: assignment.stepId, actorId: assignment.actorId, evidenceReferences,
  })
}

async function* audit(
  run: Run,
  model: ServiceClassifier,
  check: InvoiceChecker,
  recordScore: RecordScore,
): AsyncGenerator<ActiveStep, RunResult, void> {
  yield 'classifying'
  const dispatch = invoke(run, dispatcherId, { action: 'discover', skill: 'dispatch' },
    () => dispatchChecker(model, run.input.note))
  if (dispatch.submission.kind === 'rejected') return { state: 'rejected', reason: dispatch.submission.reason }
  const classification = dispatch.submission.payload
  run.events.append({ kind: 'classification', stepId: 'classifying', classification: classification.classification })
  if (classification.kind === 'abstain') return { state: 'review', reason: classification.classification.reason }

  yield 'finding-checker'
  const request = classification.request
  const service = classification.classification.service
  if (request.requesterId !== dispatcherId || request.skill !== service || request.requiredAction !== 'check-rate') {
    return { state: 'rejected', reason: 'wrong-checker-request' }
  }
  const checkers = discover(run.profiles, run.startingScores, request, run.excludedCheckerId)
  run.events.append({ kind: 'discovery', stepId: 'finding-checker', request, decision: checkers })
  if (checkers.kind === 'no-match') {
    return { state: 'failed', reason: run.excludedCheckerId === undefined ? 'no-checker' : 'no-alternative-checker' }
  }
  run.checkerId = checkers.winner.id

  yield 'pricing'
  const evidence = run.input.evidence
  const checker = getProfile(run.profiles, checkers.winner.id)
  const priced = assign(run, checker.id, { action: 'check-rate', skill: service })
  const input = createCheckerInput(evidence, service)
  const challengeResult = checkPricingChallenges(run, priced, input, recordScore)
  if (challengeResult !== undefined) return challengeResult
  const submitted = priced.bind(checker.id)({
    claim: priced.assignment,
    payload: structuredClone(await check(structuredClone(checker), structuredClone(input))),
  })
  if (submitted.kind === 'rejected') return { state: 'rejected', reason: submitted.reason }
  const proposed = submitted.payload
  const quoteVerification = proposed !== undefined && proposed.service !== service
    ? { kind: 'rejected', reason: 'wrong-service' } as const
    : verifyQuote(evidence, proposed)
  if (quoteVerification.kind !== 'verified') {
    const evidenceReferences = Object.values(proposed?.references ?? {})
    const classifierMismatch = quoteVerification.reason === 'wrong-service' && proposed?.service === service
    const decision = classifierMismatch ? 'review' : quoteVerification.kind
    const priceComparison = quoteVerification.reason === 'wrong-amount' && proposed !== undefined
      ? { claimedDeltaCents: proposed.deltaCents, expectedDeltaCents: quoteVerification.expectedDeltaCents }
      : undefined
    run.events.append({
      kind: 'verification', stepId: 'pricing', actorId: checker.id, decision,
      reason: quoteVerification.reason, evidenceReferences, priceComparison,
    })
    if (decision === 'rejected' && proposed !== undefined) {
      recordScore({ assignment: priced.assignment, evidenceReferences }, 'false-submission')
    }
    return { state: decision, reason: quoteVerification.reason }
  }
  const quote = quoteVerification.quote
  const evidenceReferences = Object.values(quote.references)
  run.events.append({
    kind: 'verification', stepId: 'pricing', actorId: checker.id, decision: 'verified',
    reason: 'quote-matches-sources', evidenceReferences, quote,
  })
  recordContribution(run, dispatch.assignment, [quote.references.serviceRecord])
  recordContribution(run, priced.assignment, evidenceReferences)

  yield 'finding-writer'
  const writerDispatch = invoke(run, dispatcherId, { action: 'discover', skill: 'dispatch' },
    () => dispatchWriter(quoteVerification))
  if (writerDispatch.submission.kind === 'rejected') {
    return { state: 'rejected', reason: writerDispatch.submission.reason }
  }
  const writerRequest = writerDispatch.submission.payload
  if (writerRequest?.requesterId !== dispatcherId || writerRequest.requiredAction !== 'write-draft'
    || writerRequest.skill !== 'draft') return { state: 'rejected', reason: 'wrong-writer-request' }
  const writers = discover(run.profiles, run.startingScores, writerRequest)
  run.events.append({ kind: 'discovery', stepId: 'finding-writer', request: writerRequest, decision: writers })
  if (writers.kind === 'no-match') return { state: 'failed', reason: 'no-writer' }

  yield 'drafting'
  const drafted = invoke(run, writers.winner.id, { action: 'write-draft', skill: 'draft' }, () => writeDraft(structuredClone(quote)))
  if (drafted.submission.kind === 'rejected') return { state: 'rejected', reason: drafted.submission.reason }
  const writing = drafted.submission.payload
  const draftVerification = verifyDraft(quote, writing.kind === 'proposed' ? writing.draft : undefined)
  run.events.append({
    kind: 'verification', stepId: 'drafting', actorId: writers.winner.id, decision: draftVerification.kind,
    reason: draftVerification.kind === 'verified' ? 'draft-matches-quote' : draftVerification.reason, evidenceReferences,
  })
  if (draftVerification.kind === 'rejected') {
    if (writing.kind === 'proposed') recordScore({ assignment: drafted.assignment, evidenceReferences }, 'false-submission')
    return { state: 'rejected', reason: draftVerification.reason }
  }
  recordContribution(run, drafted.assignment, evidenceReferences)
  const draft = draftVerification.draft
  if (quote.disposition === 'review') return { state: 'review', reason: 'underbilled', quote, draft }
  return { state: 'completed', reason: quote.disposition, quote, draft }
}

const eventLoopClock: RunClock = {
  pause: (_step, signal) => yieldToEventLoop(undefined, { signal }),
}

export function createAuditSession(options: AuditSessionOptions = {}): AuditSession {
  const { profiles = demoProfiles, clock = eventLoopClock, checker = checkInvoice, pricingChallenges = [], createRunId } = options
  const model = trainServiceClassifier(trainingNotes)
  let reputation = createReputationState()
  if (options.startingScores !== undefined) {
    reputation = { ...reputation, scores: structuredClone(options.startingScores) }
  }
  if (options.startingOutcomes) reputation = { ...reputation, consumedOutcomes: new Set(options.startingOutcomes) }
  let nextRun = 1
  let active: Run | undefined

  function start(input: InvoiceCase): RunHandle {
    if (active !== undefined) throw new Error('An audit is already active')
    const id = createRunId?.() ?? `run-${nextRun++}`
    const run: Run = {
      id, input: structuredClone(input), profiles: structuredClone(profiles), startingScores: reputation.scores,
      startingOutcomes: reputation.consumedOutcomes,
      events: createRunEventLog(id), contributions: [], pricingChallenges: structuredClone(pricingChallenges),
      excludedCheckerId: options.excludedCheckerId, step: 'created',
    }
    active = run
    const controller = new AbortController()
    let resolveCompletion!: (result: RunSnapshot) => void
    const completion = new Promise<RunSnapshot>((resolve) => { resolveCompletion = resolve })
    const recordScore: RecordScore = ({ assignment, evidenceReferences }, kind) => {
      const { actorId, runId, stepId, skill } = assignment
      const outcome = { kind, actorId, runId, stepId, skill, taskId: run.input.evidence.invoice.id }
      const update = applyReputationOutcome(reputation, outcome)
      if (update.kind === 'neutral') return
      run.events.append({
        kind: 'reputation', stepId, decision: update.kind, outcome, before: update.before.score, after: update.after.score,
        scoreChange: update.scoreChange, evidenceReferences,
      })
      reputation = update.state
    }

    function finish(result: RunResult): void {
      if (run.result !== undefined) return
      if (result.state === 'completed') {
        for (const contribution of run.contributions) recordScore(contribution, 'verified-at-completion')
      }
      run.contributions.length = 0
      run.result = result
      run.events.append({ kind: 'terminal', stepId: run.step, state: result.state, reason: result.reason })
      active = undefined
      resolveCompletion(snapshot(run))
      if (result.state === 'stopped') controller.abort()
    }

    async function drive(): Promise<void> {
      const workflow = audit(run, model, checker, recordScore)
      try {
        while (run.result === undefined) {
          run.events.append({ kind: 'stage', stepId: run.step })
          await clock.pause(run.step, controller.signal)
          if (run.result !== undefined) return
          const progress = await workflow.next()
          if (run.result !== undefined) return
          if (progress.done) {
            finish(progress.value)
            return
          }
          run.step = progress.value
        }
      } catch {
        finish({ state: 'failed', reason: 'runtime-error' })
      }
    }

    void drive()
    return {
      inspect: () => snapshot(run),
      captureReplay: () => {
        const originalCheckerId = replayChecker(run)
        if (originalCheckerId === undefined) return
        return {
          parentRunId: run.id, policyVersion: auditPolicyVersion, originalCheckerId, checker,
          input: structuredClone(run.input), profiles: structuredClone(run.profiles),
          outcomes: new Set(run.startingOutcomes),
          scores: structuredClone(run.startingScores), pricingChallenges: structuredClone(run.pricingChallenges),
        }
      },
      stop: () => {
        finish({ state: 'stopped', reason: 'operator-stop' })
        return snapshot(run)
      },
      completion,
    }
  }

  return {
    start,
    getReputation: (actorId, skill) => ({ ...getSkillReputation(reputation.scores, actorId, skill) }),
    listProfiles: () => structuredClone([...profiles.values()]),
  }
}
