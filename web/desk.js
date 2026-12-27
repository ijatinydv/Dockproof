const element = (id) => document.getElementById(id)
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const money = (cents) => currency.format(cents / 100)
const activeStates = new Set(['created', 'classifying', 'finding-checker', 'pricing', 'finding-writer', 'drafting'])
const states = {
  created: 'Starting', classifying: 'Reading service note', 'finding-checker': 'Finding checker',
  pricing: 'Checking charges', 'finding-writer': 'Finding writer', drafting: 'Writing draft',
  completed: 'Completed', stopped: 'Stopped', rejected: 'Rejected', review: 'Needs review', failed: 'Unable to complete',
}
const reasons = {
  self: 'Requester', 'wrong-skill': 'Skill mismatch', 'same-owner': 'Same owner',
  'permission-denied': 'Permission denied', disabled: 'Disabled', 'below-floor': 'Below 40-point floor',
  'no-checker': 'No checker qualified', 'no-writer': 'No writer qualified',
  'identity-mismatch': 'Claimed identity differs from the sender',
  'unauthorized-endorsement': 'Peer endorsements are unauthorized',
  'wrong-amount': 'Submitted amounts disagree with the sources',
  'quote-matches-sources': 'Quote matches the invoice and rate sheet',
  'draft-matches-quote': 'Draft matches the verified quote',
  'operator-stop': 'Verified work stays in the register. Unfinished work and pending credit were discarded.',
  'missing-service-record': 'The authoritative service record is missing',
  'no-evidence': 'The note has no recognized service terms', 'near-tie': 'The service note is ambiguous',
  underbilled: 'The invoice underbills the authorized charge', dispute: 'Dispute verified', clear: 'Charge verified',
}

let desk
let run
let cursor = 0
let quoted
let pending = false
let timer
let generation = 0
const sources = new Map()
const runButton = element('run')

function node(tag, text, className) {
  const result = document.createElement(tag)
  if (text !== undefined) result.textContent = text
  if (className) result.className = className
  return result
}

async function request(path, command) {
  const response = await fetch(path, command === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error)
  return body
}

function describe(reason) {
  return reasons[reason] ?? reason.replaceAll('-', ' ')
}

function notice(message = '') {
  const box = element('notice')
  box.textContent = message
  box.hidden = !message
}

function addSource(label, references, lines) {
  const details = node('details')
  details.append(node('summary', label), ...lines.map((line) => node('p', line)))
  element('sources').append(details)
  for (const reference of references) sources.set(reference, details)
}

function renderInvoice(invoiceCase) {
  const { invoice, serviceRecord, tariff, liftgateAuthorization } = invoiceCase.evidence
  const { reference, billedCents } = invoice.freightLine
  element('invoice-id').textContent = invoice.id
  element('shipment-service').textContent = serviceRecord
    ? `${serviceRecord.service[0].toUpperCase()}${serviceRecord.service.slice(1)} delivery` : 'Service record missing'
  element('billed').textContent = money(billedCents)
  element('sources').replaceChildren()
  sources.clear()
  addSource('Service note', serviceRecord ? [serviceRecord.reference] : [], [
    invoiceCase.note,
    ...(serviceRecord ? [`${serviceRecord.reference} · Recorded as ${serviceRecord.service}`] : []),
  ])
  if (tariff && serviceRecord) {
    const rate = tariff[serviceRecord.service]
    const references = [rate.reference]
    const lines = [
      `${rate.reference} · ${serviceRecord.service} base ${money(rate.baseCents)}`,
      `Liftgate ${money(rate.liftgateCents)} per authorized use`,
    ]
    if (liftgateAuthorization) {
      references.push(liftgateAuthorization.reference)
      lines.push(`${liftgateAuthorization.reference} · ${liftgateAuthorization.quantity} authorized`)
    }
    addSource('Rate sheet', references, lines)
  }
  addSource('Invoice line', [reference], [`${reference} · Freight charge ${money(billedCents)}`])
}

function currentProfiles() {
  return run?.profiles ?? desk?.profiles ?? []
}

function profileName(id) {
  return currentProfiles().find((profile) => profile.id === id)?.displayName ?? id
}

function renderDirectory() {
  const entries = currentProfiles().map((profile) => {
    const entry = node('article', undefined, 'profile')
    const scores = Object.entries(profile.scores).map(([skill, trust]) => `${skill} ${trust.score}`)
    entry.append(node('h3', profile.displayName), node('p', `${profile.owner} · ${profile.status}`),
      node('p', profile.allowedActions.length ? profile.allowedActions.map(describe).join(', ') : 'No permissions'),
      node('p', scores.length ? scores.join(' · ') : 'No skill scores'))
    return entry
  })
  element('profile-list').replaceChildren(...entries)
}

function reveal(details, moveFocus = true) {
  if (!details) return
  details.open = true
  details.classList.add('selected')
  if (moveFocus) {
    details.querySelector('summary').focus({ preventScroll: true })
    details.scrollIntoView({ block: 'nearest' })
  }
}

function sourceLink(reference) {
  if (!sources.has(reference)) return node('p', reference)
  const button = node('button', reference, 'source-link')
  button.type = 'button'
  button.addEventListener('click', () => reveal(sources.get(reference)))
  return button
}

function orderingReason(candidate, winner) {
  if (!winner || candidate.id === winner.id) return 'Selected'
  if (candidate.score < winner.score) return 'Lower score'
  if (candidate.verifiedCompletions < winner.verifiedCompletions) return 'Fewer verified jobs'
  return 'Agent ID tie-break'
}

function candidateTable(decision, skill) {
  const table = node('table', undefined, 'event-table')
  const headings = node('tr')
  for (const name of ['Agent', 'Score', 'Decision']) headings.append(node('th', name))
  table.createTHead().append(headings)
  const body = table.createTBody()
  for (const candidate of [...decision.candidates, ...decision.exclusions]) {
    const profile = currentProfiles().find(({ id }) => id === candidate.id)
    const row = body.insertRow()
    const identity = row.insertCell()
    identity.append(node('strong', profile?.displayName ?? candidate.id))
    if (profile) {
      identity.append(document.createTextNode(profile.owner), node('br'),
        document.createTextNode(profile.allowedActions.length ? profile.allowedActions.map(describe).join(', ') : 'No permissions'))
    }
    const score = row.insertCell()
    score.textContent = candidate.score
    score.title = `${skill} · ${candidate.verifiedCompletions} verified jobs`
    row.insertCell().textContent = candidate.reason ? describe(candidate.reason) : orderingReason(candidate, decision.winner)
  }
  return table
}

function eventContent(event) {
  switch (event.kind) {
    case 'classification': {
      const { classification } = event
      const classified = classification.kind === 'classified'
      return [
        classified ? `Piper inferred ${classification.service} service` : 'Piper abstained',
        [node('p', classified ? `Supporting terms · ${classification.supportingTokens.join(', ')}`
          : describe(classification.reason))],
      ]
    }
    case 'discovery': {
      const { decision, request: query } = event
      const matched = decision.kind === 'selected'
      return [
        matched ? `Piper selected ${profileName(decision.winner.id)}` : `No eligible ${query.skill} partner`,
        [node('p', `${query.skill} · ${describe(query.requiredAction)}`), candidateTable(decision, query.skill)],
      ]
    }
    case 'verification': {
      const { actorId, decision, reason, evidenceReferences, priceComparison } = event
      const lines = [node('p', describe(reason))]
      if (priceComparison) lines.push(node('p',
        `Claimed excess ${money(priceComparison.claimedDeltaCents)} · Verified excess ${money(priceComparison.expectedDeltaCents)}`))
      return [
        `${profileName(actorId)} · ${event.stepId === 'pricing' ? 'Quote' : 'Draft'} ${decision}`,
        [...lines, ...evidenceReferences.map(sourceLink)],
      ]
    }
    case 'reputation': {
      const { outcome, before, after, decision } = event
      return [
        `${profileName(outcome.actorId)} · ${outcome.skill} ${before} → ${after}`,
        [node('p', decision === 'duplicate' ? 'Duplicate attempt · No additional score change' : describe(outcome.kind))],
      ]
    }
    case 'terminal':
      return [states[event.state], [node('p', describe(event.reason))]]
  }
}

function appendEvent(event) {
  const content = eventContent(event)
  if (content === undefined) return
  const [title, lines] = content
  const entry = node('li')
  const details = node('details', undefined, 'event')
  details.id = `event-${event.sequence}`
  const summary = node('summary')
  summary.append(node('span', String(event.sequence).padStart(2, '0'), 'event-number'), document.createTextNode(title))
  const body = node('div', undefined, 'event-body')
  body.append(...lines)
  details.append(summary, body)
  entry.append(details)
  element('events').append(entry)
  element('register-empty').hidden = true
}

function renderAmounts() {
  const quote = quoted?.quote
  element('allowed').textContent = quote ? money(quote.allowedCents) : '—'
  element('disputed').hidden = !quote
  element('dispute-empty').hidden = Boolean(quote)
  if (quote) element('disputed').textContent = money(quote.disposition === 'dispute' ? quote.deltaCents : 0)
}

function active() {
  return run !== undefined && activeStates.has(run.state)
}

function controls() {
  const nextStatus = run ? states[run.state] : desk ? 'Idle' : 'Connecting'
  if (element('run-status').textContent !== nextStatus) element('run-status').textContent = nextStatus
  runButton.textContent = active() ? 'Stop' : 'Run audit'
  runButton.disabled = !desk
  runButton.setAttribute('aria-disabled', String(pending || !desk))
  element('reset').disabled = pending || !desk || active()
}

function clearRun() {
  run = undefined
  quoted = undefined
  cursor = 0
  element('events').replaceChildren()
  element('draft').hidden = true
  element('register-empty').hidden = false
  element('register-run').textContent = 'Awaiting run'
  for (const details of sources.values()) details.classList.remove('selected')
  renderAmounts()
}

function applyRun(next) {
  if (run?.id !== next.id) clearRun()
  run = next
  element('register-run').textContent = next.id
  for (const event of next.events) {
    if (event.sequence <= cursor) continue
    cursor = event.sequence
    if (event.kind === 'verification' && event.quote) quoted = { quote: event.quote, sequence: event.sequence }
    appendEvent(event)
  }
  renderAmounts()
  if (next.result?.draft) {
    element('draft-text').textContent = next.result.draft.text
    element('draft').hidden = false
  }
  if (element('profiles').open) renderDirectory()
  controls()
}

function schedulePoll() {
  if (active() && !pending) timer = setTimeout(poll, 300)
}

async function poll() {
  const requestGeneration = generation
  try {
    const next = await request(`/api/runs/${run.id}?after=${cursor}`)
    if (generation !== requestGeneration) return
    applyRun(next)
    notice()
  } catch (error) {
    if (generation !== requestGeneration) return
    notice(error.message)
  }
  schedulePoll()
}

async function loadDesk() {
  desk = await request('/api/profiles')
  renderInvoice(desk.invoice)
  const id = desk.activeRunId ?? desk.latestCleanRunId
  if (id) applyRun(await request(`/api/runs/${id}`))
}

async function command(action) {
  if (pending) return
  pending = true
  generation += 1
  clearTimeout(timer)
  controls()
  notice()
  try {
    await action()
  } catch (error) {
    notice(error.message)
  } finally {
    pending = false
    controls()
    schedulePoll()
  }
}

runButton.addEventListener('click', () => {
  void command(async () => {
    if (active()) {
      applyRun(await request(`/api/runs/${run.id}/stop`, {}))
      return
    }
    const { id } = await request('/api/runs', { scenario: 'clean' })
    applyRun(await request(`/api/runs/${id}`))
  })
})
element('reset').addEventListener('click', () => {
  void command(async () => {
    desk = await request('/api/reset', {})
    clearRun()
  })
})
element('directory').addEventListener('click', () => {
  renderDirectory()
  element('profiles').showModal()
})
element('disputed').addEventListener('click', () => {
  if (!quoted) return
  reveal(sources.get(quoted.quote.references.rateRule), false)
  reveal(element(`event-${quoted.sequence}`))
})

void command(loadDesk)
