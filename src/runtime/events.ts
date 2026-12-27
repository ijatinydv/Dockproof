import type { Assignment, GateDecision } from '../network/identity.ts'

interface SubmissionEvent {
  readonly kind: 'submission'
  readonly stepId: string
  readonly claim: Assignment
  readonly decision: GateDecision
}

export type RunEventData = SubmissionEvent

export type RunEvent = RunEventData & { readonly runId: string; readonly sequence: number }

export interface RunEventLog {
  readonly append: (event: RunEventData) => void
  readonly read: () => readonly RunEvent[]
}

export function createRunEventLog(runId: string): RunEventLog {
  const events: RunEvent[] = []
  return {
    append(event) {
      events.push({ ...structuredClone(event), runId, sequence: events.length + 1 })
    },
    read: () => structuredClone(events),
  }
}
