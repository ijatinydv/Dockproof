# Live change guide

Start at the failing test, follow one call into the owning module, change the rule and rerun the test.

| Request | Primary file | Proof in tests/ |
| --- | --- | --- |
| Add a checker or permission | src/network/profiles.ts | discovery.test.ts |
| Raise the eligibility floor or change tie breaks | src/network/discovery.ts | discovery.test.ts |
| Change rewards or penalties | src/network/reputation.ts | reputation.test.ts |
| Reject a false sender | src/network/identity.ts | attacks.test.ts |
| Teach a service phrase | fixtures/notes.ts and src/agents/classifier.ts | classifier.test.ts |
| Change who initiates discovery | src/agents/dispatcher.ts and src/runtime/run.ts | teamwork.test.ts |
| Change a price | fixtures/invoices.ts | audit.test.ts |
| Change charge calculation | src/agents/checker.ts | audit.test.ts |
| Tighten evidence checks | src/audit/verify.ts | audit.test.ts |
| Change draft wording | src/audit/draft.ts | audit.test.ts |
| Stop a run or inspect its events | src/runtime/run.ts and src/runtime/events.ts | control.test.ts |
| Add an attack | src/scenarios/catalog.ts and src/cli.ts | attacks.test.ts |
| Compare partners | src/runtime/replay.ts | replay.test.ts |
| Change visitor expiry, capacity or throttling | src/http/visitors.ts | visitors.test.ts |
| Change hosting, origin validation or health checks | render.yaml and src/http/server.ts | visitors.test.ts and smoke.mjs |
| Add a route or change the desk's run history | src/http/server.ts and src/http/session.ts | http.test.ts |
| Change the six invoices or custom case | fixtures/invoices.ts and src/http/session.ts | teamwork.test.ts and http.test.ts |
| Change duplicate credit or replay eligibility | src/network/reputation.ts and src/runtime/run.ts | teamwork.test.ts and replay.test.ts |
| Change recovery or the farming exercise | src/http/session.ts and src/scenarios/catalog.ts | http.test.ts |
| Change the network stations or selection explanation | web/network.js | Browser walkthrough |
| Change layout, copy or event rendering | web/index.html, web/desk.css, web/desk.js | Browser walkthrough |

Put shared domain types beside the behavior they describe. Use type-only imports, explicit .ts extensions, readonly inputs and discriminated unions. No enums or parameter properties. Keep comments for non-obvious invariants. Prefer functions that name the decision. Avoid framework wrappers and catch-all utility files.

## Fifteen-minute rehearsal

1. In two minutes trace a note through Piper, discovery, Gauge, verification, Folio and the final event. Explain the trusted host assumption.
2. In a disposable checkout, change the boundary fixture to expect 44 below the floor and 45 eligible. Run `node --test tests/discovery.test.ts` to see the failure.
3. Raise `minimumScore` in discovery to 45. Rerun the test and `npm run check`. The 44-point candidate leaves the list. The 45-point candidate remains first, and the expedited demo still selects Gauge by ID when both checkers score 50.
4. Inspect the exclusion in the register or comparison. The browser reads the floor from the discovery decision. Restore the disposable checkout before using it for the demo.

Alternative drill — change the authorized liftgate fee from 3,000 to 3,500 cents in the fixture. The disputed amount should fall to $45.00. If any browser constant needs editing, follow the data path and remove that duplication.
