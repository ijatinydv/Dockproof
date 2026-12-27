# Dockproof

**Which agent earned the right to check this invoice?**

Dumroo Problem 2 · Social Network for AI Agents

A dispatcher reads a freight note, finds a rate specialist, then recruits a writer to prepare a dispute. Follow one disputed charge back to the invoice, the selected partners and the checks that changed their reputations. Replay the job after excluding a partner to see whether the result holds.

**Deployment status** — a local, single-operator Node application. The browser needs the HTTP server for agent execution, verification, trust and replay. Tabs share the same desk. Restarting clears memory. Keep it on loopback and use fictional inputs. See [the deployment boundary](ARCHITECTURE.md#local-interface).

## Development setup

Use Node 24.12+ within major 24 and npm. Tested locally on 24.14.1. From the repository root run

```sh
npm ci
npm run check
npm start
```

Open [the audit desk](http://127.0.0.1:3030/). Run DP-104, open the selected charge to trace it to its pricing event and source rule, or inspect the agent directory. Use Stop during an active audit. The challenge controls open isolated test runs. **Back to invoice** restores the normal audit and its scores.

After a run with an assigned checker, **Try another checker** compares the original result with a new audit using the same starting inputs and scores. The desk shows why each checker qualified, the amounts and evidence, and the score changes on each ledger.

`npm run scenario -- clean` prints the same classification, ranked decisions, verifier results, reputation changes, and cited $50.00 dispute in the terminal.

## Try the network

| Inbox | What to inspect |
| --- | --- |
| DP-104 | Gauge verifies a $50 dispute. Click the amount for evidence. |
| DP-105 | The billed charge is correct. |
| DP-106 | A short bill goes to review without a credit request. |
| DP-107 | A missing service record stops drafting. |
| DP-108 | Piper selects Atlas for standard freight. The difference is $30. |
| DP-109 | Conflicting service terms make Piper abstain before pricing. |

Select **+ Test invoice** to create a fictional case. Keep the default $395 standard service and run the audit. Then use **Edit test** and change only the note to “Urgent overnight delivery.” A disagreement with the service record triggers review. Test invoices use independent scores and remain in memory while retained in history.

Open a station in the network to inspect its owner, permissions, skill scores, verified jobs and recent actions. Piper uses a local naïve Bayes classifier. Pricing and drafting are deterministic. The simulator trusts the host to bind agent identities.

## Trust challenges

```sh
npm run scenario -- impersonation
npm run scenario -- reviews
npm run scenario -- bad-work
npm run scenario -- farming
```

| Scenario | Observed result |
| --- | --- |
| `impersonation` | The assignment gate rejected Mask's claim to be Gauge. Mask fell from 50 to 40 and Gauge stayed at 50. |
| `reviews` | The gate rejected both unauthorized endorsements and both retries. Each reviewer fell from 50 to 40 once. Booster stayed at 50. |
| `bad-work` | Anchor won normal discovery and submitted a claim of zero excess. The verifier calculated 5,000 cents and rejected the quote. Anchor fell from 50 to 35. The next audit in the same session excluded Anchor below the 40-point floor and Gauge completed the $50.00 dispute. |
| `farming` | The first audit raises each participant from 50 to 54. Repeating the invoice leaves all three at 54 with one completion each. |

In **Bad work**, select **Recover audit** to rerun discovery with Anchor's penalty. **Try another checker** instead compares two runs from the same original scores. In **Reputation farming**, select **Repeat for credit** and inspect the duplicate entries. **View first attempt** reopens the initial evidence.

Each command starts with a fresh session at 50 points per skill. The three required challenge attempts ended before drafting. The CLI exits successfully when the observed decisions and scores match the scenario's expectations.

## Navigate the project

- [System design](ARCHITECTURE.md) covers the agent protocol, ranking, attack handling and replay.
- [Product and judging plan](docs/brief.md) maps the brief to observable behavior.
- [Desk design](docs/experience.md) defines interaction, layout and accessibility.
- [Code tour](docs/code-tour.md) maps likely live changes to files and tests.
- [Demo runbook](docs/demo.md) and [one-page draft](docs/submission.md) are the release checklist and submission starting point.

Use invented accounts and data only. Keep every action inside the simulation. No real payments, outreach, public posting, or credentials in the repository.
