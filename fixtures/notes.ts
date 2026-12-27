import type { LabeledNote } from '../src/agents/classifier.ts'

export const trainingNotes: readonly LabeledNote[] = [
  { service: 'standard', note: 'Routine scheduled regular delivery' },
  { service: 'standard', note: 'Standard economy flexible shipment' },
  { service: 'standard', note: 'Normal scheduled weekday freight' },
  { service: 'standard', note: 'Routine regular standard delivery' },
  { service: 'expedited', note: 'Urgent priority rapid delivery' },
  { service: 'expedited', note: 'Expedited express immediate shipment' },
  { service: 'expedited', note: 'Rush priority overnight freight' },
  { service: 'expedited', note: 'Urgent rapid expedited delivery' },
]

export const heldOutNotes: readonly LabeledNote[] = [
  { service: 'standard', note: 'Economy routing suits this load.' },
  { service: 'standard', note: 'Book a normal weekday pickup.' },
  { service: 'expedited', note: 'RUSH this replacement to the terminal.' },
  { service: 'expedited', note: 'Use express overnight transport.' },
]
