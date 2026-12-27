# The audit desk

Design direction — a freight clerk's paper invoice beside a live dispatch register. Use an editorial split layout. Warm stock #F7F5EF, ink #182622, accent #00604C, muted text #52615B and thin rules #CED4CB. Use Georgia for the invoice total and wordmark, Segoe UI with tabular numerals for working text. No remote fonts. The memorable interaction is tracing a charge to the exact agent event that justified it.

## First frame

The ink masthead contains Test invoice, Agent directory and Reset. A row below it opens four isolated challenges. The shipment inbox, live status and Run control sit above a two-column workspace. The left sheet emphasizes the verified difference. The right side shows the three handoffs and the available rate checkers, followed by an expandable register.

On narrow screens the live route comes first, including the verified amount. Each comparison label occupies its own row above both values. Selecting an agent opens the directory at that profile.

## Decisions and recovery

- Run changes in place to Stop. Keep it reachable while scrolling. During work append a numbered line with actor, verb and reason. Expand inline to show the candidate table, owner, permissions, relevant skill score and why the runner-up lost. Preserve manual scroll and focus.
- Select a verified charge to highlight the corresponding event and source rule. Select an event to reveal its inputs. After completion show the local draft and **Try another checker**. Compare two aligned columns with only changed fields emphasized. Show that the original score is unchanged.
- Challenges are clearly labeled separate test runs. Each reveals the claimed action, observed response, score changes and evidence. Use text plus a distinct symbol for blocked, accepted and uncertain. Never prefill a success state. Include a path back to the original invoice.
- On stop retain the last accepted event and say what was discarded. On no match show the failed filter. On disconnect say “Connection lost. Checking audit status…” and reconcile before enabling Run. On expired history offer a fresh run.
- Below 760px retain billed, allowed and disputed rows, keep controls sticky and expand evidence inline. No horizontal page scroll at 375px. Use real buttons, visible focus, 44px tap areas, polite status announcements and reduced motion. Only transition the selected rule highlight for 150 ms.

## Usability check

At 1440px and 375px, ask a fresh reader to start, stop, rerun, explain the $50, name the losing candidate and find the actual penalty without narration. Repeat by keyboard. Fix any step requiring instructions before adding visual polish.
