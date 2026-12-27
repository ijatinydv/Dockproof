# Dockproof · AI use and corrections

Codex was the only AI assistant used. It helped compare the briefs, design the system, implement and review code, test the browser and API, prepare deployment configuration, and draft the submission and narration. The owner deployed the service. The application uses a local classifier for note interpretation and deterministic policies for pricing, drafting and trust. It makes no hosted model calls.

| What went wrong in AI-assisted work | What changed | Evidence |
| --- | --- | --- |
| Opening an older report could show a later score of 58 instead of its recorded 54. | Capture the profile view at completion. | f2459b7 · tests/http.test.ts |
| A hardcoded 40 remained in the interface during a trial change to 45. | Read the eligibility floor from the discovery decision. | 3f419b9 · tests/discovery.test.ts |
| A checker changing its local tariff could also change the verifier’s evidence and replay input. | Copy inputs and proposals across the agent boundary. | d2a9c9e · tests/teamwork.test.ts |
| Thirteen runs of one invoice could raise Gauge from 50 to 100. | Award credit once per invoice and step in a ledger. Preserve credit history in comparisons. | 1ee2471 · tests/teamwork.test.ts and tests/replay.test.ts |

The clean deployment-preparation checkout passed 75 tests. The hosted smoke test checked asset delivery, two separate visitor sessions, the $50 dispute, bad-work rejection, recovery and reset isolation. The detailed attack outcomes come from the scenario runs. All data used in these checks was synthetic.
