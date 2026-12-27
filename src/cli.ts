import type { RunSnapshot } from './runtime/run.ts'
import { createScenario, scenarioKeys } from './scenarios/catalog.ts'

function printRun(run: RunSnapshot): void {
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
        if (event.priceComparison !== undefined) {
          const { claimedDeltaCents, expectedDeltaCents } = event.priceComparison
          console.log(`   Claimed excess ${claimedDeltaCents} cents. Independently verified excess ${expectedDeltaCents} cents.`)
        }
        break
      case 'submission': {
        const { decision, claim } = event
        if (decision.kind === 'rejected' || event.stepId === 'pricing') {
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
}

const key = process.argv[2]
const scenario = process.argv.length === 3 && key !== undefined ? createScenario(key) : undefined
if (scenario === undefined) {
  console.error(`Usage: npm run scenario -- <${scenarioKeys.join('|')}>`)
  process.exitCode = 1
} else {
  const { session, input, expectedState, expectedReason, scoreSubjects, followUp } = scenario
  const run = await session.start(input).completion
  printRun(run)
  let matches = run.state === expectedState && run.result?.reason === expectedReason
  if (scoreSubjects.length > 0) {
    console.log(`Expected ${expectedState} (${expectedReason}). Observed ${run.state} (${run.result?.reason}).`)
    for (const { actorId, skill, expectedScore } of scoreSubjects) {
      const score = session.getReputation(actorId, skill).score
      console.log(`${actorId} ${skill} score expected ${expectedScore}, observed ${score}.`)
      if (score !== expectedScore) matches = false
    }
  }
  if (matches && followUp !== undefined) {
    console.log('\nNext audit in the same session')
    const next = await session.start(input).completion
    printRun(next)
    const discovery = next.events.find((event) => event.kind === 'discovery' && event.stepId === 'finding-checker')
    const decision = discovery?.kind === 'discovery' ? discovery.decision : undefined
    const exclusion = decision?.exclusions.find(({ id }) => id === followUp.excludedId)
    matches = decision?.kind === 'selected' && decision.winner.id === followUp.checkerId
      && exclusion?.reason === 'below-floor' && next.result?.state === 'completed'
      && next.result.quote.deltaCents === followUp.deltaCents
  }
  if (matches && key === 'farming') {
    console.log('\nRepeat the same invoice with a fresh run ID')
    const repeated = await session.start(input).completion
    printRun(repeated)
    const credits = repeated.events.filter(event => event.kind === 'reputation')
    matches = repeated.state === 'completed' && credits.length === scoreSubjects.length
      && credits.every(event => event.decision === 'duplicate' && event.scoreChange === 0)
    console.log(matches ? 'Duplicate credit blocked.' : 'Unexpected repeat result.')
  }
  if (!matches) process.exitCode = 1
}
