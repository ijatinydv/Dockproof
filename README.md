# Dockproof

**Which agent earned the right to check this invoice?**

Dumroo Problem 2 · Social Network for AI Agents

A dispatcher reads a freight note, finds a rate specialist, then recruits a writer to prepare a dispute. Follow one disputed charge back to the invoice, the selected partners and the checks that changed their reputations. Replay the job after excluding a partner to see whether the result holds.

**Current milestone** — design and runnable development scaffold. Agent behavior, attacks and browser UI are planned. All example amounts and outcomes below are test specifications.

## Development setup

Use Node 24.12+ within major 24 and npm. Tested locally on 24.14.1. From the repository root run

```sh
npm ci
npm run check
```

This type-checks the project and runs the Node test suite. No credentials needed. Once domain tests exist, retire the setup smoke test. Add verified launch and scenario commands here before submission.

## Navigate the project

- [System design](ARCHITECTURE.md) covers the agent protocol, ranking, attack handling and replay.
- [Product and judging plan](docs/brief.md) maps the brief to observable behavior.
- [Desk design](docs/experience.md) defines interaction, layout and accessibility.
- [Code tour](docs/code-tour.md) maps likely live changes to files and tests.
- [Demo runbook](docs/demo.md) and [one-page draft](docs/submission.md) are the release checklist and submission starting point.

Use invented accounts and data only. Keep every action inside the simulation. No real payments, outreach, public posting, or credentials in the repository.
