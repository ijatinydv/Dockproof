const stations = document.querySelectorAll('.station')
const partners = document.getElementById('partners')
const explanation = document.getElementById('decision')

export function renderNetwork(run, profiles, describe) {
  const events = run?.events ?? []
  const name = id => profiles.find(profile => profile.id === id)?.displayName ?? id
  const discovery = step => events.find(event => event.kind === 'discovery' && event.stepId === step)
  const selection = discovery('finding-checker')
  const decision = selection?.decision
  const writing = discovery('finding-writer')
  const classification = events.find(event => event.kind === 'classification')?.classification
  const stages = [
    ['piper', 'dispatch', 'Ready', classification?.kind === 'classified', ['created', 'classifying', 'finding-checker']],
    [decision?.winner?.id, selection?.request.skill, 'Awaiting note', false, ['pricing', 'finding-writer']],
    [writing?.decision.winner?.id, 'draft', 'Awaiting quote', false, ['drafting']],
  ]
  stations.forEach((button, index) => {
    const [id, skill, waiting, read, steps] = stages[index]
    const score = profiles.find(profile => profile.id === id)?.scores[skill]?.score
    const verified = events.some(e => e.kind === 'verification' && e.actorId === id && e.decision === 'verified')
    const change = events.find(e => e.kind === 'reputation' && e.outcome.actorId === id)
    const working = steps.includes(run?.state)
    const failed = change?.scoreChange < 0
    button.disabled = !id
    button.dataset.actor = id ?? ''
    button.dataset.status = failed ? 'failed' : working ? 'active' : read || verified ? 'verified' : 'waiting'
    button.querySelector('strong').textContent = id ? name(id) : 'Unassigned'
    button.querySelector('span').textContent = change ? `Trust ${change.before} → ${change.after}`
      : working ? 'Working…' : id && score !== undefined ? `Trust ${score}` : run?.result ? 'No handoff' : waiting
  })
  const options = profiles.filter(profile => profile.allowedActions.includes('check-rate'))
  const rows = options.map(profile => {
    const candidate = decision?.candidates.find(item => item.id === profile.id)
    const excluded = decision?.exclusions.find(item => item.id === profile.id)
    const selected = decision?.winner?.id === profile.id
    const detail = selected ? 'Selected' : excluded?.reason === 'below-floor' ? `${excluded.score} < ${decision.minimumScore}`
      : excluded ? describe(excluded.reason) : candidate ? 'Reserve' : profile.skills.join(' / ')
    return { id: profile.id, selected, detail, name: profile.displayName }
  })
  const signature = JSON.stringify(rows)
  if (partners.dataset.signature !== signature) {
    partners.dataset.signature = signature
    partners.replaceChildren(...rows.map(row => {
      const button = document.createElement('button')
      button.dataset.actor = row.id
      button.classList.toggle('chosen', row.selected)
      const title = document.createElement('strong')
      title.textContent = row.name
      button.append(title, document.createTextNode(row.detail))
      return button
    }))
  }
  const rejected = events.find(event => event.kind === 'submission' && event.decision.kind === 'rejected')
  const price = events.find(event => event.kind === 'verification' && event.priceComparison)?.priceComparison
  const below = decision?.exclusions.find(entry => entry.reason === 'below-floor')
  const [first, second] = decision?.candidates ?? []
  let text = 'Piper reads the note, recruits a checker and sends verified charges to a writer.'
  if (run) text = 'Reading the shipment note before choosing a partner…'
  if (classification?.kind === 'classified') text = `“${classification.supportingTokens.join('”, “')}” suggest ${classification.service} service.`
  if (first) {
    const why = !second ? 'Only eligible checker' : first.score !== second.score ? 'Highest skill score'
      : first.verifiedCompletions !== second.verifiedCompletions ? 'More verified jobs' : 'Equal trust and experience. Agent ID broke the tie'
    text = `${name(first.id)} selected for ${selection.request.skill} freight. ${why}.`
  }
  if (below) text = `${name(below.id)} scored ${below.score}, below the ${decision.minimumScore} minimum. ${first ? name(first.id) + ' selected.' : 'No eligible partner.'}`
  if (events.some(e => e.kind === 'reputation' && e.decision === 'duplicate' && e.outcome.kind === 'verified-at-completion')) {
    text = 'Already credited for this invoice. Rechecking the same work earns no more trust.'
  }
  if (run?.result && ['failed', 'stopped', 'review'].includes(run.state)) text = describe(run.result.reason)
  if (rejected) text = `${name(rejected.decision.authenticatedActorId)} · ${describe(rejected.decision.reason)}`
  if (price) text = `${name(first.id)} claimed $${(price.claimedDeltaCents / 100).toFixed(2)} excess. Independent check found $${(price.expectedDeltaCents / 100).toFixed(2)}.`
  explanation.textContent = text
}
