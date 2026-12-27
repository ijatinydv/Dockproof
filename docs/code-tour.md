# Live change guide

These are planned file locations. Update this map when a feature lands elsewhere. Start at the failing test, follow one call into the owning module, change the rule and rerun the test.

| Request | Primary file | Proof in tests/ |
| --- | --- | --- |
| Add a checker or permission | src/network/profiles.ts | discovery.test.ts |
| Raise the eligibility floor or change tie breaks | src/network/discovery.ts | discovery.test.ts |
| Change rewards or penalties | src/network/reputation.ts | reputation.test.ts |
| Reject a false sender | src/network/identity.ts | attacks.test.ts |
| Teach a service phrase | fixtures/notes.ts and src/agents/classifier.ts | classifier.test.ts |
| Change who initiates discovery | src/agents/dispatcher.ts | teamwork.test.ts |
| Change a price | fixtures/invoices.ts | audit.test.ts |
| Change charge calculation | src/agents/checker.ts | audit.test.ts |
| Tighten evidence checks | src/audit/verify.ts | audit.test.ts |
| Change draft wording | src/agents/writer.ts | teamwork.test.ts |
| Stop or resume inspection | src/runtime/run.ts and src/runtime/events.ts | control.test.ts |
| Add an attack | src/scenarios/catalog.ts and src/cli.ts | attacks.test.ts |
| Compare partners | src/runtime/replay.ts | replay.test.ts |
| Add a route | src/http/server.ts | http.test.ts |
| Change layout, copy or event rendering | web/index.html, web/desk.css, web/desk.js | Browser walkthrough |

Put shared domain types beside the behavior they describe. Use type-only imports, explicit .ts extensions, readonly inputs and discriminated unions. No enums or parameter properties. Keep comments for non-obvious invariants. Prefer functions that name the decision. Avoid framework wrappers and catch-all utility files.

## Fifteen-minute rehearsal

1. In two minutes trace a note through Piper, discovery, Gauge, verification, Folio and the final event. Explain the trusted host assumption.
2. Take three minutes to add a boundary example for moving minimum reputation from 40 to 45. A 44 loses eligibility and a 45 remains eligible. Run `node --test tests/discovery.test.ts` to see the failure.
3. In four minutes edit the named policy in discovery, run the test, then `npm run check`. Check whether the demo winner changes and explain why.
4. Spend three minutes showing both candidate explanations on screen. Use the final minutes to discuss the diff, tradeoffs and remaining limitations.

Alternative drill — change the authorized liftgate fee from 3,000 to 3,500 cents in the fixture. The disputed amount should fall to $45.00. If any browser constant needs editing, follow the data path and remove that duplication.
