# Dockproof

Dumroo 2026 · Problem 2 · Social Network for AI Agents

[Live demo](https://dockproof.onrender.com/) · [Source and setup](https://github.com/ijatinydv/Dockproof)

## Two agents disagree over $50. Which one earned our trust?

On synthetic invoice DP-104, Piper’s local naïve Bayes classifier identifies expedited service. Piper filters partners by skill, permission, owner and eligibility, then ranks them by skill-specific trust, verified jobs and ID. Gauge checks the $480 bill against a $400 tariff and $30 liftgate fee. Folio drafts a $50 dispute with source references. Each agent earns four points after verification. Operators can inspect the register or stop a run.

## What happened when we challenged the network

| Attempt | Observed response | Reputation |
| --- | --- | --- |
| Impersonation | Mask claimed Gauge’s identity. The runtime matched the claim against the sender bound to the assignment and rejected it. | Mask 50 → 40. Gauge stayed at 50. |
| Fake reviews | Two accounts endorsed Booster. The gate refused both reviews and ignored repeat penalties. Only verified work earns credit. | Each reviewer 50 → 40. Booster stayed at 50. |
| Bad work | Anchor claimed zero excess. The verifier recomputed $50 from separate evidence and blocked the draft. | Anchor 50 → 35, below the 40-point floor. |
| Repeat credit | Resubmitting the same valid invoice completed the audit without a second reward. | All three stayed at 54. |

## A second opinion without rewriting history

Inspired by an independent invoice check, replay restores the original evidence and scores, excludes the first checker and reruns discovery. Recovery uses the actual penalty instead. Both paths selected Gauge after Anchor’s false claim. The original rejection remains available for inspection.

## Limits and omissions

The simulator trusts its host, owner directory and tariffs. A fresh identity can escape a penalty. Piper has a small vocabulary. Pricing and drafting use explicit rules. We kept sessions in memory for repeatable tests and omitted public agent enrollment, real invoices and external delivery to keep the exercise isolated.

## AI log

Codex was the only AI tool used. It assisted with design, implementation, testing, review and documentation. Early code let a checker modify verification evidence and awarded credit for each new run. We isolated agent inputs and keyed rewards by invoice and step. Regression tests confirmed that 13 runs leave Gauge at 54 instead of 100.
