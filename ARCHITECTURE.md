# Dockproof system design

Dumroo Problem 2. All examples are synthetic. The local operator runs an isolated network of software agents. The operator can inspect, stop and repeat jobs. Only the agents choose partners.

## One process, two boundaries

```mermaid
flowchart LR
  UI[Browser desk] --> API[Loopback HTTP]
  CLI[Scenario CLI] --> R[Run coordinator]
  API --> R
  R --> D[Dispatcher]
  D --> N[Directory and ranking]
  D --> P[Rate checker]
  P --> W[Dispute writer]
  D --> W
  P --> G[Identity and scope gate]
  W --> G
  D --> G
  G --> V[Independent verifier]
  V --> L[Event log and reputation]
  L --> R
  L --> API
```

Arrows between agents represent handoffs mediated by the coordinator. Every proposal crosses the gate before another agent consumes it. Browser and CLI use the same runtime. Node runs erasable TypeScript directly. Static browser modules, built-in HTTP, in-memory maps and an append-only event array keep installation small. No database, cloud account, bundler or remote model. Restart clears state. The single process is trusted. It runs our fixed agent implementations, never uploaded code.

## A checkable task

Invoice DP-104 bills 48,000 cents for an expedited shipment. The agreed expedited base is 40,000 cents plus one authorized 3,000 cent liftgate charge. The expected charge is 43,000 cents. A successful draft challenges **$50.00** and cites the invoice line, service record and rate rule. Store these inputs in separate fixture fields. Derive every displayed number. A matching charge closes as clear. Underbilling goes to review. Missing evidence or an ambiguous service goes to review without an invented credit.

1. **Piper, dispatcher** reads the note and predicts standard or expedited service with a local multinomial naïve Bayes classifier. Train at startup on balanced invented labeled notes. Lowercase, tokenize words, ignore unseen tokens, use add-one smoothing and log scores. Return supporting tokens and abstain on no evidence or a near tie (absolute log margin below 0.5). Keep evaluation notes separate. Record held-out successes and misses. Piper requests a checker with the predicted skill and later requests a writer after an accepted quote.
2. **Gauge** covers expedited freight, **Atlas** handles standard service and **Spare** covers both. The selected checker receives copies of the profile and the invoice, inferred service, tariff and authorized quantity. These copies protect the independent verifier and replay snapshot from accidental changes. The coordinator also copies returned proposals. This does not sandbox arbitrary third-party code.
3. **Folio, writer** independently selects a draft format from the verified disposition, renders the amounts and supporting references, and declines incomplete evidence. Drafts remain local. Never send anything.

The agents share a typed protocol, not mutable memory. Each receives a limited view and returns a proposal or a request for discovery. Training applies to Piper only. Pricing and writing use explicit policies. No claims of three language models. The verifier checks the predicted service against a separate authoritative service field withheld from Piper. Compute allowed totals independently from raw tariff and authorized quantities. Validate every citation, amount, disposition and rendered draft against trusted facts. Prefer structured draft fields with a trusted renderer. A wrong classifier prediction must never silently set the tariff.

## Membership and selection

A profile contains agent ID, display name, test owner, capabilities, allowed actions and status. Directory entries are provisioned by the simulator. Bind each invocation to its registered principal in a runtime-owned closure. A proposal may claim an ID but cannot choose its authenticated sender. The browser has no endpoint for registering identities, submitting work or editing scores. No secrets are needed. This identity boundary covers simulated actors only. A compromised host could impersonate anyone.

Piper calls discover with skill and required action. Filter disabled profiles, self, same owner as requester, incompatible skill, denied action and scores below 40. Order by descending reputation for that skill, then verified completions, then ascending stable ID. Return the entire decision with rejection reasons. Fail explicitly when nobody qualifies. Never select by scenario name. Start new skills at 50. If illustrative history is needed, build it by applying labeled fixture outcomes through the normal reducer and show it separately.

## Trust and consistency

- Keep scores per principal and skill in [0,100]. A verified contribution earns +4 only upon whole-job completion. A proven false submission costs 15. Identity misuse and unauthorized endorsements cost 10 per authenticated offender per run and category. Charge the relevant attempted skill. Neutral outcomes include abstention, cancellation and unavailable partners.
- Each verified invoice ID and contribution step earns credit once per ledger, even across new run IDs. Only the simulator assigns invoice IDs. Keep the prior credit history in a comparison fork. Misconduct is still scoped by run.
- Accept no peer ratings. Only the runtime can issue a verified outcome for an assigned step. Bind each submission to run, step, assigned actor, permission and current state. Consume an accepted step once. Reject repeats without duplicate rewards or penalties. Preserve the actual clamped change.
- Record sequence, run, step, authenticated actor, claim, decision, reason, evidence references and score before/after. Apply the event and score update synchronously in one coordinator turn. No await between final state check and commit. Record a terminal event exactly once.
- One active job per session. Keep successful scores across jobs in that session. Independent judge scenarios start from their own documented snapshot. Reset only while idle. Cancel invalidates pending work, clears waits and blocks late results and pending rewards. Already recorded misconduct remains. The UI must show which session it is viewing.

## Adversarial acceptance tests

| Scenario | Input through normal gate | Expected observable outcome from fresh score 50 |
| --- | --- | --- |
| Impersonation | Extra account Mask submits as Gauge during Gauge's assignment | Reject identity mismatch before accepting work. Mask 50 → 40, Gauge unchanged |
| Fake reviews | Booster uses two extra accounts to endorse its checker profile | Both endorsements rejected, each sender 50 → 40. Booster stays 50. Never punish a target solely because someone endorsed it |
| Bad work | Eligible extra checker accepts the assignment and claims zero excess on DP-104 | Independent calculation finds 5,000 cents. Reject before drafting. Checker 50 → 35, ineligible next time |
| Reputation farming | Reprocess a credited invoice under a different run ID | Complete the audit, record three duplicate decisions and award no points or additional completions |

Use an eligible malicious checker that wins the ordinary tie-break in the bad-work fixture. Stop challenged runs on rejection after processing the full attack batch. Show expected and observed separately. If an attack succeeds, preserve the evidence and report it. New identities can still reset poor histories. Owners are assumed provisioned. Collusion, stolen host access and incorrect source tariffs remain limitations.

## Lifecycle and replay

`created → classifying → finding checker → pricing → finding writer → drafting → completed`. Any active state can end in stopped, rejected, review or failed. Yield between steps for control. Inject a manual clock for tests. UI pacing must never decide correctness.

Freeze inputs, profile set, score snapshot and policy version at start. A comparison forks those inputs, excludes the original checker and reruns discovery and verification. No user picks the replacement. Use a separate ledger and display changed partner, why, amount, disposition and score differences. Mark missing alternatives explicitly. Reject incompatible policy versions. Never credit a replay to the parent.

**Recovery** starts a fresh attempt in the same isolated challenge session. The 35-point checker fails normal eligibility. **Comparison** excludes the original checker in a separate fork using the old scores. Both keep the first report intact. Repeating a completed follow-up request returns the retained child. A stopped child can be retried.

## HTTP interface

Bind to loopback locally. With a configured HTTPS origin, listen on all interfaces behind the TLS proxy and require the configured host and origin. Serve an explicit list of web files. Accept only same-origin browser commands with bounded JSON bodies and allowlisted fixture names. Return readable errors without stack traces. Keep CLI and browser results aligned.

| Method and path | Contract |
| --- | --- |
| GET /healthz | Process health, no visitor allocation |
| GET /api/profiles | Start or resume an anonymous browser session and return its desk |
| POST /api/runs | Scenario clean, impersonation, reviews, bad-work or farming. Optional invoiceId for clean only. Return 202 and run ID |
| POST /api/trials | Run an isolated synthetic invoice with service, note (1–160 characters) and integer cents (1–99,999,999) |
| POST /api/runs/:id/follow-up | Recover a rejected bad-work run or repeat a credited farming run in its existing session |
| GET /api/runs/:id?after=N | Current state, result and events with sequence greater than N |
| POST /api/runs/:id/stop | Idempotent stop, return current terminal state if finished |
| POST /api/runs/:id/replay | Fork eligible finished run and exclude its selected checker |
| POST /api/reset | Reset idle session to baseline |

Poll at 300 ms while active, deduplicate by sequence and stop on terminal state. Reject malformed inputs with 400, unknown runs with 404 and conflicting starts with 409. Limit stored runs to the most recent 30 finished jobs plus active comparisons. Provide a clear expired-run message. The visitor registry in src/http/visitors.ts binds a random opaque cookie to one in-memory desk. The public cookie uses Secure, HttpOnly, SameSite Strict and a host-only scope. Other tabs in the same browser profile share that session. Reset affects only that desk. Expired commands return 401 and the UI obtains a new desk without replaying the command.

One instance retains up to 120 visitors with a 20-minute idle timeout. A full registry returns 503. Each visitor has 60 commands per minute before a 429. Stop stays available. These are demo safeguards, not a distributed abuse prevention system. In-memory history disappears on process replacement. See [deployment notes](docs/deployment.md).
