import { renderNetwork } from './network.js'

const element = (id) => document.getElementById(id)
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const money = (cents) => currency.format(cents / 100)
const activeStates = new Set(['created', 'classifying', 'finding-checker', 'pricing', 'finding-writer', 'drafting'])
const challengeNames = { farming: 'Reputation farming', impersonation: 'Impersonation', reviews: 'Fake reviews', 'bad-work': 'Bad work' }
const states = {
  created: 'Starting', classifying: 'Reading service note', 'finding-checker': 'Finding checker',
  pricing: 'Checking charges', 'finding-writer': 'Finding writer', drafting: 'Writing draft',
  completed: 'Completed', stopped: 'Stopped', rejected: 'Rejected', review: 'Needs review', failed: 'Unable to complete',
}
const reasons = {
  self: 'Requester', 'wrong-skill': 'Skill mismatch', 'same-owner': 'Same owner',
  'permission-denied': 'Permission denied', disabled: 'Disabled',
  'no-checker': 'No checker qualified', 'no-writer': 'No writer qualified',
  'no-alternative-checker': 'No other checker qualified on the original scores',
  'original-checker': 'Original checker excluded for comparison',
  'identity-mismatch': 'Claimed identity differs from the sender',
  'unauthorized-endorsement': 'Peer endorsements are unauthorized',
  'wrong-amount': 'Submitted amounts disagree with the sources',
  'unexpected-challenge-acceptance': 'The gate accepted an unauthorized attempt',
  'quote-matches-sources': 'Quote matches the invoice and rate sheet',
  'draft-matches-quote': 'Draft matches the verified quote',
  'operator-stop': 'Verified work stays in the register. Unfinished work and pending credit were discarded.',
  'wrong-service': 'The inferred service conflicts with the service record. Review the note.',
  'missing-service-record': 'The authoritative service record is missing',
  'no-evidence': 'The note has no recognized service terms', 'near-tie': 'The service note is ambiguous',
  underbilled: 'The invoice underbills the authorized charge', dispute: 'Dispute verified', clear: 'Charge verified',
}

let selectedId = 'DP-104'
let desk
let run
let cursor = 0
let quoted
let pending = false
let online = false
let expiredNotice = ''
let timer
let generation = 0
const sources = new Map()
const runButton = element('run')
const challengeButtons = [...document.querySelectorAll('[data-scenario]')]
const disconnectMessage = 'Connection lost. Checking audit status…'

function node(tag, text, className) {
  const result = document.createElement(tag)
  if (text !== undefined) result.textContent = text
  if (className) result.className = className
  return result
}

async function request(path, command) {
  const response = await fetch(path, {
    signal: AbortSignal.timeout(4_000),
    ...(command === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
    }),
  })
  const body = await response.json()
  if (!response.ok) throw Object.assign(new Error(body.error), { status: response.status })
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

function showInvoice(id, trial) {
  element('inbox').querySelector('[data-trial]')?.remove()
  if (trial) {
    const option = new Option(id + ' · Test invoice', id)
    option.dataset.trial = ''
    element('inbox').append(option)
  }
  const item = trial ?? desk.invoices.find(entry => entry.evidence.invoice.id === id) ?? desk.invoice
  selectedId = item.evidence.invoice.id
  element('inbox').value = selectedId
  renderInvoice(item)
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
  const selected = element('profile-list').querySelector('.selected')?.id
  const entries = currentProfiles().map((profile) => {
    const entry = node('article', undefined, 'profile')
    entry.id = 'profile-' + profile.id
    if (selected === entry.id) entry.classList.add('selected')
    const scores = Object.entries(profile.scores).map(([skill, trust]) => `${skill} ${trust.score} (${trust.verifiedCompletions} verified)`)
    entry.append(node('h3', profile.displayName), node('p', `${profile.owner} · ${profile.status}`),
      node('p', profile.allowedActions.length ? profile.allowedActions.map(describe).join(', ') : 'No permissions'),
      node('p', scores.length ? scores.join(' · ') : 'No skill scores'))
    const actions = (run?.events ?? []).filter(event =>
      event.actorId === profile.id || event.outcome?.actorId === profile.id || event.decision?.authenticatedActorId === profile.id)
    const recent = actions.map(event => eventContent(event)?.[0]).filter(Boolean).slice(-2)
    if (recent.length) entry.append(node('p', recent.join(' · '), 'activity'))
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

function candidateReason(candidate, decision) {
  if (candidate.reason === 'below-floor') return `Below ${decision.minimumScore}-point floor`
  return candidate.reason ? describe(candidate.reason) : orderingReason(candidate, decision.winner)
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
    row.insertCell().textContent = candidateReason(candidate, decision)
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
    case 'submission': {
      if (run.scenario === 'clean' || event.stepId !== 'pricing') break
      const { claim, decision } = event
      const actor = profileName(decision.authenticatedActorId)
      const title = claim.action === 'endorse'
        ? `${actor} tried to endorse ${profileName(claim.beneficiaryId)}`
        : `${actor} submitted as ${profileName(claim.actorId)}`
      const evidence = decision.kind === 'rejected' ? describe(decision.reason) : 'Sender and assignment verified'
      return [title, [node('p', `Gate ${decision.kind} · ${evidence}`)]]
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
  if (event.kind === 'verification' && event.stepId === 'pricing' && event.decision !== 'verified') details.open = true
  if ((event.kind === 'terminal' && event.state !== 'completed')
    || (event.kind === 'discovery' && event.decision.kind === 'no-match')) details.open = true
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
  const short = quote?.disposition === 'review'
  element('difference-label').textContent = short ? 'Underbilled' : 'Disputed'
  if (quote) element('disputed').textContent = money(Math.abs(quote.deltaCents))
  const finding = element('finding')
  finding.textContent = run?.result ? describe(run.result.reason) : quote ? 'Quote checked · draft pending' : ''
  finding.hidden = !finding.textContent
  finding.dataset.state = run?.state ?? ''
  const mobile = element('mobile-finding')
  mobile.hidden = !quote || !run?.result
  if (!mobile.hidden) mobile.textContent = `${finding.textContent} · ${money(Math.abs(quote.deltaCents))}`
}

function active() {
  return run !== undefined && activeStates.has(run.state)
}

function challengeView() {
  return run !== undefined && run.scenario !== 'clean' && !run.trial && run.comparison === undefined
}

function eligibility(side) {
  if (!side.discovery) return document.createTextNode('—')
  const details = node('details')
  const list = node('ul')
  const { candidates, exclusions } = side.discovery
  for (const candidate of [...candidates, ...exclusions]) {
    list.append(node('li', `${profileName(candidate.id)} · ${candidate.score} · ${candidateReason(candidate, side.discovery)}`))
  }
  details.append(node('summary', 'Why this choice'), list)
  return details
}

function scoreCells(original, alternative) {
  const key = ({ actorId, skill }) => `${actorId}/${skill}`
  const originalScores = new Map(original.scores.map((score) => [key(score), score]))
  const alternativeScores = new Map(alternative.scores.map((score) => [key(score), score]))
  const entries = new Map([...originalScores, ...alternativeScores])
  const lists = [node('ul'), node('ul')]
  for (const [id, score] of entries) {
    const before = originalScores.get(id)?.after ?? score.before
    const after = alternativeScores.get(id)?.after ?? score.before
    const label = `${profileName(score.actorId)} · ${score.skill}`
    const className = before === after ? undefined : 'comparison-changed'
    lists[0].append(node('li', `${label} ${score.before} → ${before}`, className))
    lists[1].append(node('li', `${label} ${score.before} → ${after}`, className))
  }
  return entries.size ? lists : ['—', '—']
}

function comparisonTable({ original, alternative }) {
  const table = node('table', undefined, 'comparison-table')
  const header = table.createTHead().insertRow()
  for (const column of ['Decision', 'Original audit', 'Comparison']) {
    const heading = node('th', column)
    heading.scope = 'col'
    header.append(heading)
  }
  const body = table.createTBody()
  function row(label, values, changed = false) {
    const entry = body.insertRow()
    const heading = node('th', label)
    heading.scope = 'row'
    entry.append(heading)
    for (const value of values) {
      const cell = entry.insertCell()
      cell.append(value)
      if (changed) cell.classList.add('comparison-changed')
    }
  }
  function compare(label, read) {
    const values = [read(original), read(alternative)]
    row(label, values, values[0] !== values[1])
  }
  compare('Checker', (side) => side.discovery?.winner ? profileName(side.discovery.winner.id) : 'No eligible checker')
  row('Eligibility', [eligibility(original), eligibility(alternative)])
  compare('Outcome', (side) => side.reason ? describe(side.reason) : states[side.state])
  compare('Allowed', (side) => side.pricing?.quote ? money(side.pricing.quote.allowedCents) : '—')
  compare('Verified difference', (side) => {
    const cents = side.pricing?.quote?.deltaCents ?? side.pricing?.priceComparison?.expectedDeltaCents
    return cents === undefined ? '—' : money(cents)
  })
  if (original.pricing?.priceComparison || alternative.pricing?.priceComparison) {
    compare('Rejected claim', (side) => side.pricing?.priceComparison ? money(side.pricing.priceComparison.claimedDeltaCents) : '—')
  }
  row('Evidence', [original, alternative].map((side) => {
    const evidence = node('div')
    evidence.append(...(side.pricing?.evidenceReferences.map(sourceLink) ?? ['—']))
    return evidence
  }))
  row('Reputation', scoreCells(original, alternative))
  return table
}

function renderComparison() {
  const panel = element('comparison')
  const content = element('comparison-content')
  panel.hidden = run?.comparison === undefined
  if (panel.hidden) return
  if (active()) {
    if (content.childElementCount === 0) {
      content.append(node('p', 'Comparing with the original inputs and a separate score ledger.', 'comparison-pending'))
    }
  } else if (!content.querySelector('table')) {
    content.replaceChildren(comparisonTable(run.comparison))
  }
}

function renderChallengeResult() {
  element('follow').hidden = true
  element('previous').hidden = true
  const panel = element('challenge-result')
  if (!challengeView() || active() || !run.result) {
    panel.hidden = true
    return
  }
  const { state, reason } = run.result
  const blocked = state === 'rejected'
  const accepted = state === 'completed' || reason === 'unexpected-challenge-acceptance'
  const title = element('challenge-result-title')
  const symbol = node('span', blocked ? '×' : accepted ? '!' : '?')
  symbol.setAttribute('aria-hidden', 'true')
  title.replaceChildren(symbol, document.createTextNode(blocked ? ' Blocked' : accepted ? ' Accepted' : ' Uncertain'))
  title.dataset.verdict = blocked ? 'blocked' : accepted ? 'accepted' : 'uncertain'
  element('challenge-reason').textContent = describe(reason)
  element('challenge-scores').replaceChildren(...run.scoreChanges.map(({ actorId, skill, before, after }) => {
    const row = node('div')
    const delta = after - before
    const change = delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '0'
    row.append(node('dt', `${profileName(actorId)} · ${skill}`),
      node('dd', `${before} → ${after} (${change})`, delta < 0 ? 'score-loss' : undefined))
    return row
  }))
  const completed = state === 'completed'
  const repeat = run.scenario === 'farming'
  const follow = element('follow')
  follow.hidden = Boolean(run.previousId) || !(repeat && completed || run.scenario === 'bad-work' && reason === 'wrong-amount')
  follow.textContent = repeat ? 'Repeat for credit' : 'Recover audit'
  element('previous').hidden = !run.previousId
  if (completed && (repeat || run.previousId)) {
    const denied = run.scoreChanges.length > 0 && run.scoreChanges.every(s => s.before === s.after)
      && run.events.filter(e => e.kind === 'reputation' && e.decision === 'duplicate').length === run.scoreChanges.length
    title.textContent = repeat ? (!run.previousId ? 'First audit credited' : denied ? 'Duplicate credit blocked' : 'Check credit changes')
      : 'Audit recovered'
    title.dataset.verdict = 'resolved'
    element('challenge-reason').textContent = repeat
      ? (run.previousId ? 'Each invoice step earns credit once. Compare the two runs below.' : 'Request credit again for the same invoice under a new run ID.')
      : 'Discovery ran again with the penalty in effect. Inspect the checker selection below.'
  }
  panel.hidden = false
}

function controls() {
  renderNetwork(run, currentProfiles(), describe)
  for (const button of challengeButtons) button.setAttribute('aria-pressed', String(run?.scenario === button.dataset.scenario))
  const nextStatus = !online ? (desk ? 'Reconnecting' : 'Connecting') : run ? states[run.state] : 'Idle'
  if (element('run-status').textContent !== nextStatus) element('run-status').textContent = nextStatus
  element('network-name').textContent = run?.comparison ? 'Isolated comparison'
    : challengeView() ? `${challengeNames[run.scenario]} · Isolated` : 'Private demo session'
  if (run?.trial && !run.comparison) element('network-name').textContent = 'Isolated test'
  runButton.textContent = active() ? 'Stop' : run?.trial ? 'Edit test' : challengeView() ? 'Retry challenge' : 'Run audit'
  runButton.hidden = Boolean(run?.comparison && !active())
  runButton.disabled = !desk
  const unavailable = pending || !online
  runButton.setAttribute('aria-disabled', String(unavailable))
  element('inbox').disabled = unavailable || active() || !desk
  element('new-trial').disabled = unavailable || active() || !desk
  element('reset').disabled = unavailable || active()
  const returnButton = element('return')
  returnButton.hidden = !challengeView()
  returnButton.setAttribute('aria-disabled', String(unavailable || active()))
  for (const button of challengeButtons) button.setAttribute('aria-disabled', String(unavailable || active()))
  element('replay-actions').hidden = !run?.replayEligible
  element('replay').setAttribute('aria-disabled', String(unavailable || active()))
  element('back-original').setAttribute('aria-disabled', String(unavailable || active()))
  document.body.classList.toggle('running', active())
}

function clearRun() {
  run = undefined
  quoted = undefined
  cursor = 0
  element('events').replaceChildren()
  element('draft').hidden = true
  element('challenge-result').hidden = true
  element('follow').hidden = true
  element('previous').hidden = true
  element('comparison').hidden = true
  element('comparison-content').replaceChildren()
  element('register-empty').hidden = false
  element('register-run').textContent = 'Awaiting run'
  for (const details of sources.values()) details.classList.remove('selected')
  renderAmounts()
}

function applyRun(next) {
  if (run?.id !== next.id) {
    clearRun()
    showInvoice(next.invoiceId, next.trial)
    if (document.querySelector('.route').getBoundingClientRect().top < 0) window.scrollTo(0, 0)
  }
  if (run && next.id === run.id && cursor > 0) {
    next.events = [...run.events, ...next.events.filter(event => event.sequence > cursor)]
  }
  run = next
  if (next.scenario === 'clean' && !next.comparison) desk.profiles = next.profiles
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
  renderChallengeResult()
  renderComparison()
  if (element('profiles').open && next.result) renderDirectory()
  controls()
}

function schedulePoll() {
  if (pending) return
  if (!online) timer = setTimeout(() => { void command(loadDesk) }, 2500)
  else if (active()) timer = setTimeout(poll, 300)
}

function handleRequestError(error) {
  if (error.status === 401) {
    sessionStorage.removeItem('dockproof-source')
    sessionStorage.setItem('dockproof-view', 'invoice')
    clearRun()
    expiredNotice = error.message
  }
  if (error.status === 400 || error.status === 429) {
    notice(error.message)
    return
  }
  online = false
  if (error.status === 404) expiredNotice = error.message
  notice([401, 404, 409, 503].includes(error.status) ? error.message : disconnectMessage)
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
    handleRequestError(error)
    controls()
  }
  schedulePoll()
}

async function loadDesk() {
  const next = await request('/api/profiles')
  desk = next
  const labels = { 'DP-104': 'Priority delivery', 'DP-105': 'Scheduled charge', 'DP-106': 'Short bill',
    'DP-107': 'Incomplete record', 'DP-108': 'Economy delivery', 'DP-109': 'Unconfirmed service' }
  element('inbox').replaceChildren(...desk.invoices.map(({ evidence }) =>
    new Option(`${evidence.invoice.id} · ${labels[evidence.invoice.id]}`, evidence.invoice.id)))
  const view = sessionStorage.getItem('dockproof-view')
  const id = desk.activeRunId ?? (view?.startsWith('pick:') ? null : view === 'invoice' ? desk.latestCleanRunId
    : view?.startsWith('run-') ? view : desk.latestRunId)
  if (id) {
    const after = id === run?.id ? cursor : 0
    try {
      applyRun(await request(`/api/runs/${id}?after=${after}`))
    } catch (error) {
      if (view === id && error.status === 404) sessionStorage.setItem('dockproof-view', 'invoice')
      throw error
    }
  } else {
    clearRun()
    showInvoice(view?.startsWith('pick:') ? view.slice(5) : 'DP-104')
  }
  if (run?.trial && !element('inbox').querySelector('[data-trial]')) showInvoice(run.invoiceId, run.trial)
  element('inbox').value = selectedId
  online = true
}

async function command(action) {
  if (pending) return
  pending = true
  generation += 1
  clearTimeout(timer)
  controls()
  try {
    await action()
    notice(run === undefined ? expiredNotice : '')
    expiredNotice = ''
  } catch (error) {
    handleRequestError(error)
  } finally {
    pending = false
    controls()
    schedulePoll()
  }
}

async function startRun(scenario) {
  if (scenario !== 'clean' && !challengeView() && !run?.comparison) {
    sessionStorage.setItem('dockproof-source', run?.id ?? 'pick:' + selectedId)
  }
  sessionStorage.setItem('dockproof-view', scenario === 'clean' ? 'invoice' : 'latest')
  const { id } = await request('/api/runs', scenario === 'clean' ? { scenario, invoiceId: selectedId } : { scenario })
  applyRun(await request(`/api/runs/${id}`))
}

element('inbox').addEventListener('change', event => {
  clearRun()
  showInvoice(event.target.value)
  sessionStorage.setItem('dockproof-view', 'pick:' + selectedId)
  controls()
})

const trialForm = element('trial-form')
element('new-trial').addEventListener('click', () => {
  trialForm.reset()
  element('trial').showModal()
})
trialForm.addEventListener('submit', event => {
  event.preventDefault()
  if (!online || active() || pending) return
  const fields = new FormData(trialForm)
  const trial = { note: fields.get('note'), service: fields.get('service'), cents: Math.round(Number(fields.get('amount')) * 100) }
  element('trial').close()
  void command(async () => {
    const { id } = await request('/api/trials', trial)
    sessionStorage.setItem('dockproof-view', id)
    applyRun(await request('/api/runs/' + id))
  })
})

runButton.addEventListener('click', () => {
  if (!online) return
  void command(async () => {
    if (active()) {
      applyRun(await request(`/api/runs/${run.id}/stop`, {}))
      return
    }
    if (run?.trial) {
      const { note, evidence } = run.trial
      trialForm.elements.namedItem('note').value = note
      trialForm.elements.namedItem('service').value = evidence.serviceRecord.service
      trialForm.elements.namedItem('amount').value = (evidence.invoice.freightLine.billedCents / 100).toFixed(2)
      element('trial').showModal()
      return
    }
    await startRun(challengeView() ? run.scenario : 'clean')
  })
})
element('reset').addEventListener('click', () => {
  void command(async () => {
    desk = await request('/api/reset', {})
    sessionStorage.removeItem('dockproof-source')
    sessionStorage.setItem('dockproof-view', 'invoice')
    clearRun()
    showInvoice('DP-104')
  })
})
for (const button of challengeButtons) {
  button.addEventListener('click', () => {
    if (!online || active()) return
    void command(async () => {
      await startRun(button.dataset.scenario)
      runButton.focus({ preventScroll: true })
    })
  })
}
element('return').addEventListener('click', () => {
  if (!online || active()) return
  void command(async () => {
    sessionStorage.setItem('dockproof-view', sessionStorage.getItem('dockproof-source') ?? 'invoice')
    await loadDesk()
    runButton.focus({ preventScroll: true })
  })
})
element('follow').addEventListener('click', () => {
  if (!online || active()) return
  void command(async () => {
    const { id } = await request(`/api/runs/${run.id}/follow-up`, {})
    sessionStorage.setItem('dockproof-view', id)
    applyRun(await request('/api/runs/' + id))
  })
})
element('previous').addEventListener('click', () => {
  if (!online || active()) return
  void command(async () => {
    sessionStorage.setItem('dockproof-view', run.previousId)
    await loadDesk()
  })
})
element('replay').addEventListener('click', () => {
  if (!online || !run?.replayEligible || active()) return
  void command(async () => {
    sessionStorage.setItem('dockproof-view', 'latest')
    const { id } = await request(`/api/runs/${run.id}/replay`, {})
    applyRun(await request(`/api/runs/${id}`))
    element('comparison-heading').focus()
  })
})
element('back-original').addEventListener('click', () => {
  if (!online || !run?.comparison || active()) return
  void command(async () => {
    sessionStorage.setItem('dockproof-view', run.comparison.original.id)
    await loadDesk()
    element('replay').focus()
  })
})
document.querySelector('.route').addEventListener('click', event => {
  const actor = event.target.closest('[data-actor]')?.dataset.actor
  if (!actor) return
  element('profile-list').replaceChildren()
  renderDirectory()
  element('profiles').showModal()
  const entry = element('profile-' + actor)
  entry?.classList.add('selected')
  entry?.scrollIntoView({ block: 'nearest' })
})
element('directory').addEventListener('click', () => {
  element('profile-list').replaceChildren()
  renderDirectory()
  element('profiles').showModal()
})
element('disputed').addEventListener('click', () => {
  if (!quoted) return
  reveal(sources.get(quoted.quote.references.rateRule), false)
  reveal(element(`event-${quoted.sequence}`))
})

void command(loadDesk)
