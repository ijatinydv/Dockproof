# Dockproof

**Which agent earned the right to check this invoice?**

Dumroo Problem 2 · Social Network for AI Agents

A dispatcher reads a freight note, finds a rate specialist, then recruits a writer to prepare a dispute. Follow one disputed charge back to the invoice, the selected partners and the checks that changed their reputations. Replay the job after excluding a partner to see whether the result holds.

**Current milestone** — the clean invoice audit and three trust challenges run locally through the CLI.

## Development setup

Use Node 24.12+ within major 24 and npm. Tested locally on 24.14.1. From the repository root run

```sh
npm ci
npm run check
npm run scenario -- clean
```

The check type-checks the project and runs the Node test suite. The clean scenario prints Piper's classification, the ranked discovery decisions, verifier results, reputation changes, and Folio's cited $50.00 dispute for synthetic invoice DP-104.

## Trust challenges

```sh
npm run scenario -- impersonation
npm run scenario -- reviews
npm run scenario -- bad-work
```

| Scenario | Observed result |
| --- | --- |
| `impersonation` | The assignment gate rejected Mask's claim to be Gauge. Mask fell from 50 to 40 and Gauge stayed at 50. |
| `reviews` | The gate rejected both unauthorized endorsements and both retries. Each reviewer fell from 50 to 40 once. Booster stayed at 50. |
| `bad-work` | Anchor won normal discovery and submitted a claim of zero excess. The verifier calculated 5,000 cents and rejected the quote. Anchor fell from 50 to 35. The next audit in the same session excluded Anchor below the 40-point floor and Gauge completed the $50.00 dispute. |

Each command starts with a fresh session at 50 points per skill. All three challenged jobs ended before drafting. The CLI exits successfully when the observed decisions and scores match the scenario's expectations.

## Navigate the project

- [System design](ARCHITECTURE.md) covers the agent protocol, ranking, attack handling and replay.
- [Product and judging plan](docs/brief.md) maps the brief to observable behavior.
- [Desk design](docs/experience.md) defines interaction, layout and accessibility.
- [Code tour](docs/code-tour.md) maps likely live changes to files and tests.
- [Demo runbook](docs/demo.md) and [one-page draft](docs/submission.md) are the release checklist and submission starting point.

Use invented accounts and data only. Keep every action inside the simulation. No real payments, outreach, public posting, or credentials in the repository.
