import { createScenario, scenarioKeys } from './scenarios/catalog.ts'

const key = process.argv[2]
const scenario = process.argv.length === 3 && key !== undefined ? createScenario(key) : undefined
if (scenario === undefined) {
  console.error(`Usage: npm run scenario -- <${scenarioKeys.join('|')}>`)
  process.exitCode = 1
} else {
  const { session, input, expectedState, expectedReason, scoreSubjects } = scenario
  const run = await session.start(input).completion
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
      case 'submission': {
        const { decision, claim } = event
        if (decision.kind === 'rejected' || decision.authenticatedActorId !== claim.actorId || claim.action === 'endorse') {
          const reason = decision.kind === 'rejected' ? ` (${decision.reason})` : ''
          const attempt = claim.action === 'endorse'
            ? `attempted to endorse ${claim.beneficiaryId}`
            : `claimed ${claim.actorId} for ${claim.action}`
          console.log(`${event.sequence} ${decision.authenticatedActorId} ${attempt}. Gate ${decision.kind}${reason}.`)
        }
        break
      }
      case 'reputation':
        console.log(`${event.sequence} ${event.outcome.actorId} ${event.outcome.skill} score ${event.before} → ${event.after} (${event.decision}).`)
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
  if (scoreSubjects.length > 0) {
    console.log(`Expected ${expectedState} (${expectedReason}). Observed ${run.state} (${result?.reason}).`)
    for (const { actorId, skill } of scoreSubjects) {
      console.log(`Final ${actorId} ${skill} score ${session.getReputation(actorId, skill).score}.`)
    }
  }
  if (run.state !== expectedState || result?.reason !== expectedReason) process.exitCode = 1
}
