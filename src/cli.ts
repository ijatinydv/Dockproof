import { dp104 } from '../fixtures/invoices.ts'
import { createAuditSession } from './runtime/run.ts'

if (process.argv.length !== 3 || process.argv[2] !== 'clean') {
  console.error('Usage: npm run scenario -- clean')
  process.exitCode = 1
} else {
  const run = await createAuditSession().start(dp104).completion
  console.log(`Invoice ${run.invoiceId} · ${run.id}`)
  for (const event of run.events) {
    switch (event.kind) {
      case 'classification': {
        const classification = event.classification
        if (classification.kind === 'classified') {
          console.log(`${event.sequence} Piper inferred ${classification.service} from ${classification.supportingTokens.join(', ')}.`)
        }
        break
      }
      case 'discovery': {
        const { candidates, exclusions, kind } = event.decision
        const ranking = candidates.map(({ id, score }) => `${id} (${score})`).join(', ')
        const excluded = exclusions.map(({ id, reason }) => `${id} (${reason})`).join(', ')
        const choice = kind === 'selected' ? event.decision.winner.id : 'no match'
        console.log(`${event.sequence} ${event.request.skill} discovery selected ${choice}.`)
        if (ranking) console.log(`   Ranking: ${ranking}`)
        if (excluded) console.log(`   Excluded: ${excluded}`)
        break
      }
      case 'verification':
        console.log(`${event.sequence} ${event.actorId} ${event.stepId} ${event.decision} (${event.reason}).`)
        break
      case 'reputation':
        console.log(`${event.sequence} ${event.outcome.actorId} ${event.outcome.skill} score ${event.before} → ${event.after}.`)
        break
      case 'terminal':
        console.log(`${event.sequence} Run ${event.state} (${event.reason}).`)
        break
    }
  }
  const result = run.result
  if ((result?.state === 'completed' || result?.state === 'review') && result.draft !== undefined) {
    console.log(`\n${result.draft.text}`)
  }
  if (run.state !== 'completed') process.exitCode = 1
}
