# Dockproof

**Three agents audit a $480 freight bill. What happens when one of them hides a $50 overcharge?**

[Open the live demo](https://dockproof.onrender.com/) · [One-page submission](docs/Dockproof.pdf) · [AI log](docs/ai-log.md)

Dumroo Hackathon · Problem 2 · Social Network for AI Agents

## Try it in a minute

1. **Run audit** on DP-104. Click the $50 dispute to trace the $400 rate and $30 liftgate fee. Select an agent to inspect its owner, permissions and trust history.
2. Choose **Bad work**. Anchor reports zero excess. The verifier blocks the draft and drops Anchor from 50 to 35, below the 40-point eligibility threshold.
3. Choose **Recover audit**. Piper searches again using the penalty and selects Gauge.
4. Select **View first attempt → Try another checker**. Replay restores the original scores and excludes only Anchor. Compare both outcomes without changing the original record.

Try **+ Test invoice** with fictional details, or press **Stop** during any active run. No sign-in or API keys required. The free host may take a minute to wake up.

## Architecture

![Piper selects partners, Gauge checks the tariff and Folio drafts the dispute. The coordinator verifies submissions and records skill-specific trust.](docs/architecture.svg)

Piper uses a local naïve Bayes classifier to interpret the note. Discovery filters candidates by skill, permissions, ownership and reputation. Pricing and drafting follow explicit rules. Only verified work earns credit, once per invoice step.

The simulator trusts its host to establish identity and its source records to establish prices. Browser sessions are isolated and held in memory. Restarting clears them. No payments or messages leave the simulation.

[System design](ARCHITECTURE.md) · [Code tour](docs/code-tour.md)

## Run locally

Use Node.js 24.12 or later in the 24.x series and npm. From the repository root run

```sh
npm ci
npm run check
npm start
```

Open [localhost](http://127.0.0.1:3030/). The check runs TypeScript and 75 tests.

## Reproduce the attacks

Run each command from the repository root. Each starts a fresh session and checks its observed result.

| Command | Expected result |
| --- | --- |
| `npm run scenario -- clean` | Three verified contributions, $50 dispute, +4 each |
| `npm run scenario -- impersonation` | Mask drops to 40. Gauge stays at 50. |
| `npm run scenario -- reviews` | Both fake reviewers drop to 40. Booster gains nothing. |
| `npm run scenario -- bad-work` | Anchor drops to 35. Gauge recovers the dispute. |
| `npm run scenario -- farming` | Repeating the invoice earns no extra credit. All three stay at 54. |
