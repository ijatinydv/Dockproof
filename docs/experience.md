# The audit desk

Design direction — a freight clerk's paper invoice beside a live dispatch register. Use an editorial split layout. Warm stock #F7F5EF, ink #182622, accent #00604C, muted text #52615B and thin rules #CED4CB. Use Georgia for the invoice total and wordmark, Segoe UI with tabular numerals for working text. No remote fonts. The memorable interaction is tracing a charge to the exact agent event that justified it.

## First frame

```text
Dockproof                         Agent directory   /   Reset
─────────────────────────────────────────────────────────────
DP-104    Freight invoice                 Test network · Idle
Expedited delivery                         [ Run audit ]
─────────────────────────────────────────────────────────────
Invoice                           Dispatch register
Billed                 $480.00    Ready to read the service note
Allowed                      —    Partner selection is automatic
Disputed                     —
                                  Inspect a decision to see its proof
Service note  ↗
Rate sheet    ↗
─────────────────────────────────────────────────────────────
Challenge the network     Impersonation   Fake reviews   Bad work
```

Show actual inputs before Run. Leave derived amounts blank until checked. No marketing page, charts without data, modal onboarding, looping animation or decorative dashboard tiles. On desktop use a 1160px work area with a 5/7 split, 32px gutter, 16px body and 44px total. Align currency on the decimal. Name the simulated network at all times.

## Decisions and recovery

- Run changes in place to Stop. Keep it reachable while scrolling. During work append a numbered line with actor, verb and reason. Expand inline to show the candidate table, owner, permissions, relevant skill score and why the runner-up lost. Preserve manual scroll and focus.
- Select a verified charge to highlight the corresponding event and source rule. Select an event to reveal its inputs. After completion show the local draft and **Try another checker**. Compare two aligned columns with only changed fields emphasized. Show that the original score is unchanged.
- Challenges are clearly labeled separate test runs. Each reveals the claimed action, observed response, score changes and evidence. Use text plus a distinct symbol for blocked, accepted and uncertain. Never prefill a success state. Include a path back to the original invoice.
- On stop retain the last accepted event and say what was discarded. On no match show the failed filter. On disconnect say “Connection lost. Checking audit status…” and reconcile before enabling Run. On expired history offer a fresh run.
- Below 760px stack the summary above the register, condense the invoice to billed and disputed rows, keep controls sticky and expand evidence inline. No horizontal page scroll at 375px. Use real buttons, visible focus, 44px tap areas, polite status announcements and reduced motion. Only transition the selected rule highlight for 150 ms.

## Usability check

At 1440px and 375px, ask a fresh reader to start, stop, rerun, explain the $50, name the losing candidate and find the actual penalty without narration. Repeat by keyboard. Fix any step requiring instructions before adding visual polish.
