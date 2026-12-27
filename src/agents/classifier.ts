import type { Service } from '../audit/invoice.ts'

export interface LabeledNote {
  readonly service: Service
  readonly note: string
}

interface ClassStatistics {
  readonly examples: number
  readonly tokenCounts: ReadonlyMap<string, number>
  readonly tokenTotal: number
}

export interface ServiceClassifier {
  readonly classes: Readonly<Record<Service, ClassStatistics>>
  readonly vocabulary: ReadonlySet<string>
}

interface ClassificationEvidence {
  readonly logScores: Readonly<Record<Service, number>>
  readonly margin: number
  readonly recognizedTokens: readonly string[]
}

export type Classification = ClassificationEvidence & (
  | { readonly kind: 'classified'; readonly service: Service; readonly supportingTokens: readonly string[] }
  | { readonly kind: 'abstain'; readonly reason: 'no-evidence' | 'near-tie' }
)

const minimumLogMargin = 0.5

function tokenize(note: string): string[] {
  return note.toLowerCase().match(/\p{L}+/gu) ?? []
}

function countClass(notes: readonly LabeledNote[], service: Service): ClassStatistics {
  const tokenCounts = new Map<string, number>()
  let examples = 0
  let tokenTotal = 0
  for (const entry of notes) {
    if (entry.service !== service) continue
    examples += 1
    for (const token of tokenize(entry.note)) {
      tokenCounts.set(token, (tokenCounts.get(token) ?? 0) + 1)
      tokenTotal += 1
    }
  }
  return { examples, tokenCounts, tokenTotal }
}

export function trainServiceClassifier(notes: readonly LabeledNote[]): ServiceClassifier {
  const standard = countClass(notes, 'standard')
  const expedited = countClass(notes, 'expedited')
  if (standard.examples === 0 || expedited.examples === 0) {
    throw new Error('Service training requires examples for both classes')
  }
  return {
    classes: { standard, expedited },
    vocabulary: new Set([...standard.tokenCounts.keys(), ...expedited.tokenCounts.keys()]),
  }
}

function tokenLogLikelihood(model: ServiceClassifier, service: Service, token: string): number {
  const { tokenCounts, tokenTotal } = model.classes[service]
  return Math.log(((tokenCounts.get(token) ?? 0) + 1) / (tokenTotal + model.vocabulary.size))
}

function serviceLogScore(model: ServiceClassifier, service: Service, tokens: readonly string[]): number {
  const totalExamples = model.classes.standard.examples + model.classes.expedited.examples
  const logPrior = Math.log(model.classes[service].examples / totalExamples)
  return tokens.reduce((score, token) => score + tokenLogLikelihood(model, service, token), logPrior)
}

export function classifyService(model: ServiceClassifier, note: string): Classification {
  const tokens = tokenize(note).filter((token) => model.vocabulary.has(token))
  const logScores = {
    standard: serviceLogScore(model, 'standard', tokens),
    expedited: serviceLogScore(model, 'expedited', tokens),
  }
  const margin = Math.abs(logScores.standard - logScores.expedited)
  const recognizedTokens = [...new Set(tokens)]
  const evidence = { logScores, margin, recognizedTokens }
  if (tokens.length === 0) return { ...evidence, kind: 'abstain', reason: 'no-evidence' }
  if (margin < minimumLogMargin) return { ...evidence, kind: 'abstain', reason: 'near-tie' }

  const service = logScores.standard > logScores.expedited ? 'standard' : 'expedited'
  const otherService = service === 'standard' ? 'expedited' : 'standard'
  const supportingTokens = recognizedTokens.filter((token) =>
    tokenLogLikelihood(model, service, token) > tokenLogLikelihood(model, otherService, token))
  return { ...evidence, kind: 'classified', service, supportingTokens }
}
