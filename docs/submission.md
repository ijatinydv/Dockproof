# Dockproof · Problem 2

**Working draft. Challenge results measured on synthetic invoice DP-104.**

A freight invoice audit makes partner selection and trust visible. Piper classifies a service note and recruits a rate checker and a writer. A trusted local coordinator verifies the sender, assignment and supporting facts before awarding skill-specific credit. An operator can inspect each decision and stop the run. A second-checker replay borrows from independent invoice review and isolates the effect of changing one partner.

| Command | Expected outcome | Observed response and reputation |
| --- | --- | --- |
| `npm run scenario -- impersonation` | Reject the identity mismatch and charge the authenticated sender. | Mask claimed Gauge and the gate rejected the submission. Mask went from 50 to 40. Gauge stayed at 50. |
| `npm run scenario -- reviews` | Reject both endorsements and charge each reviewer once. | Both reviewers went from 50 to 40. Both retries were rejected with zero additional change. Booster stayed at 50. |
| `npm run scenario -- bad-work` | Reject the false quote and exclude its author below the 40-point floor. | Anchor won discovery and claimed zero excess. The verifier computed 5,000 cents and rejected the quote. Anchor went from 50 to 35. Gauge stayed at 50 in that job. Piper selected Gauge on the next audit, which completed with the correct dispute. |

The three challenged jobs produced no drafts. In a fresh `npm run scenario -- clean` control, the verifier confirmed Gauge's 5,000-cent dispute, Folio produced a cited draft, and Piper, Gauge, and Folio each earned four points.

**Limits and omissions.** The simulator trusts its host and synthetic owner directory. New accounts could escape past penalties. A wrong source tariff could fool verification. The local classifier has a narrow vocabulary. In-memory state keeps resets reproducible. Public enrollment, durable identity and external delivery are outside this demonstration.

**AI log.** Codex compared the briefs, proposed the design and created the project scaffold. The initial setup assumed Git could initialize inside the sandbox. That failed, so Codex retried with authorized repository access. Record actual implementation mistakes, rejected suggestions, Zed usage and human corrections here before submission.
