import { dp104, invoices, shipmentInvoice } from '../../fixtures/invoices.ts'
import type { InvoiceCase } from '../audit/invoice.ts'
import type { Profile, Skill } from '../network/profiles.ts'
import type { SkillReputation } from '../network/reputation.ts'
import { startReplay, summarizeComparison } from '../runtime/replay.ts'
import type { ComparisonSide } from '../runtime/replay.ts'
import { createAuditSession } from '../runtime/run.ts'
import type { AuditSession, RunClock, RunHandle, RunSnapshot } from '../runtime/run.ts'
import { createScenario, scenarioKeys } from '../scenarios/catalog.ts'
import type { Scenario } from '../scenarios/catalog.ts'

interface ProfileView extends Profile {
  readonly scores: Readonly<Partial<Record<Skill, SkillReputation>>>
}

interface RunView extends RunSnapshot {
  readonly scenario: string
  readonly trial?: InvoiceCase
  readonly previousId?: string
  readonly profiles: readonly ProfileView[]
  readonly scoreChanges: readonly ScoreChange[]
  readonly comparison?: { readonly original: ComparisonSide; readonly alternative: ComparisonSide }
}

interface ScoreChange {
  readonly actorId: string
  readonly skill: Skill
  readonly before: number
  readonly after: number
}

interface StoredRun {
  readonly key: string
  readonly trial?: InvoiceCase
  readonly previousId?: string
  finishedScores?: readonly ScoreChange[]
  readonly handle: RunHandle
  readonly session: AuditSession
  readonly subjects: Scenario['scoreSubjects']
  readonly startingScores: readonly Omit<ScoreChange, 'after'>[]
  readonly original?: ComparisonSide
  finishedProfiles?: readonly ProfileView[]
}

interface DeskView {
  readonly invoices: readonly InvoiceCase[]
  readonly invoice: typeof dp104
  readonly profiles: readonly ProfileView[]
  readonly activeRunId: string | null
  readonly latestRunId: string | null
  readonly latestCleanRunId: string | null
}

export class DeskError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface DeskSession {
  readonly inspect: () => DeskView
  readonly start: (key: string, invoiceId?: string) => { readonly id: string }
  readonly trial: (input: Record<string, unknown>) => { readonly id: string }
  readonly followUp: (id: string) => { readonly id: string }
  readonly replay: (id: string) => { readonly id: string }
  readonly poll: (id: string, after: number) => RunView
  readonly stop: (id: string) => RunView
  readonly reset: () => DeskView
}

const historyLimit = 30

function viewProfiles(session: AuditSession, subjects: Scenario['scoreSubjects'] = []): ProfileView[] {
  return session.listProfiles().map((profile) => {
    const skills = new Set(profile.skills)
    for (const subject of subjects) {
      if (subject.actorId === profile.id) skills.add(subject.skill)
    }
    const scores = Object.fromEntries([...skills].map((skill) => [skill, session.getReputation(profile.id, skill)]))
    return { ...profile, scores }
  })
}

function viewRun(run: StoredRun, snapshot: RunSnapshot, after = 0): RunView {
  return {
    ...snapshot,
    scenario: run.key,
    previousId: run.previousId,
    trial: run.trial,
    events: snapshot.events.filter(({ sequence }) => sequence > after),
    profiles: run.finishedProfiles ?? viewProfiles(run.session, run.subjects),
    scoreChanges: run.finishedScores ?? run.startingScores.map(({ actorId, skill, before }) => ({
      actorId, skill, before, after: run.session.getReputation(actorId, skill).score,
    })),
    comparison: run.original === undefined
      ? undefined : { original: run.original, alternative: summarizeComparison(snapshot) },
  }
}

export function createDeskSession(clock: RunClock): DeskSession {
  let lastRunNumber = 0
  const runtimeOptions = { clock, createRunId: () => `run-${++lastRunNumber}` }
  let clean = createAuditSession(runtimeOptions)
  let activeRunId: string | null = null
  const runs = new Map<string, StoredRun>()

  function inspect(): DeskView {
    return {
      invoices,
      invoice: dp104,
      profiles: viewProfiles(clean),
      activeRunId,
      latestRunId: [...runs.keys()].at(-1) ?? null,
      latestCleanRunId: [...runs].findLast(([, run]) => run.key === 'clean' && run.original === undefined)?.[0] ?? null,
    }
  }

  function getRun(id: string): StoredRun {
    const run = runs.get(id)
    if (run !== undefined) return run
    const number = Number(id.slice('run-'.length))
    if (/^run-[1-9]\d*$/.test(id) && number <= lastRunNumber) {
      throw new DeskError(404, 'Run history expired. Start a fresh audit.')
    }
    throw new DeskError(404, 'Unknown audit run.')
  }

  function register(run: StoredRun): { readonly id: string } {
    const { id } = run.handle.inspect()
    activeRunId = id
    runs.set(id, run)
    void run.handle.completion.then(() => {
      run.finishedProfiles = viewProfiles(run.session, run.subjects)
      run.finishedScores = viewRun(run, run.handle.inspect()).scoreChanges
      if (activeRunId === id) activeRunId = null
      if (runs.size > historyLimit) {
        const oldest = runs.keys().next()
        if (!oldest.done) runs.delete(oldest.value)
      }
    })
    return { id }
  }

  return {
    inspect,
    start(key, invoiceId) {
      const invoice = invoiceId === undefined ? dp104 : invoices.find(item => item.evidence.invoice.id === invoiceId)
      if (!invoice || (invoiceId !== undefined && key !== 'clean')) throw new DeskError(400, 'Invalid invoice selection.')
      if (!scenarioKeys.includes(key)) throw new DeskError(400, 'Unknown scenario.')
      if (activeRunId !== null) throw new DeskError(409, 'An audit is already active.')
      const scenario = key === 'clean' ? undefined : createScenario(key, runtimeOptions)
      const session = scenario?.session ?? clean
      const subjects = scenario?.scoreSubjects ?? []
      const startingScores = subjects.map(({ actorId, skill }) => ({
        actorId, skill, before: session.getReputation(actorId, skill).score,
      }))
      const handle = session.start(scenario?.input ?? invoice)
      return register({ key, handle, session, subjects, startingScores })
    },
    trial(command) {
      if (activeRunId !== null) throw new DeskError(409, 'An audit is already active.')
      const { service, note, cents } = command
      if (Object.keys(command).length !== 3 || (service !== 'standard' && service !== 'expedited')
        || typeof note !== 'string' || !note.trim() || note.length > 160
        || typeof cents !== 'number' || !Number.isSafeInteger(cents) || cents < 1 || cents > 99_999_999) {
        throw new DeskError(400, 'Supply a service, a short fictional note and a positive amount under $1 million.')
      }
      const trial = shipmentInvoice(`TEST-${lastRunNumber + 1}`, cents, service, note.trim())
      const session = createAuditSession(runtimeOptions)
      return register({ key: 'trial', trial, handle: session.start(trial), session, subjects: [], startingScores: [] })
    },
    followUp(id) {
      if (activeRunId !== null) throw new DeskError(409, 'An audit is already active.')
      const parent = getRun(id)
      const { key, session, subjects } = parent
      const result = parent.handle.inspect().result
      const eligible = (key === 'bad-work' && result?.reason === 'wrong-amount')
        || (key === 'farming' && result?.state === 'completed')
      if (!eligible || parent.original || parent.previousId) throw new DeskError(409, 'No follow-up available.')
      const previous = [...runs.values()].findLast(run => run.previousId === id)
      if (previous && previous.handle.inspect().state !== 'stopped') return { id: previous.handle.inspect().id }
      const startingScores = subjects.map(({ actorId, skill }) => ({
        actorId, skill, before: session.getReputation(actorId, skill).score,
      }))
      const input = parent.handle.captureReplay()?.input
      if (!input) throw new DeskError(409, 'Missing task evidence.')
      return register({ key, handle: session.start(input), session, subjects, startingScores, previousId: id })
    },
    replay(id) {
      const parent = getRun(id)
      if (activeRunId !== null) throw new DeskError(409, 'An audit is already active.')
      const fork = startReplay(parent.handle.captureReplay(), runtimeOptions)
      if (fork.kind !== 'started') {
        throw new DeskError(409, fork.kind === 'incompatible'
          ? 'This audit used an incompatible policy version.' : 'This audit has no available checker snapshot.')
      }
      return register({
        key: parent.key, trial: parent.trial, handle: fork.handle, session: fork.session, subjects: parent.subjects,
        startingScores: [], original: summarizeComparison(parent.handle.inspect()),
      })
    },
    poll(id, after) {
      const run = getRun(id)
      return viewRun(run, run.handle.inspect(), after)
    },
    stop(id) {
      const run = getRun(id)
      return viewRun(run, run.handle.stop())
    },
    reset() {
      if (activeRunId !== null) throw new DeskError(409, 'Stop the active audit before resetting.')
      clean = createAuditSession(runtimeOptions)
      runs.clear()
      return inspect()
    },
  }
}
