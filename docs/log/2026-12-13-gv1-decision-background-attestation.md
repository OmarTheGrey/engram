---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV1
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0066-whose-act-on-the-timeline.md
  - packages/server/src/attest.ts
  - packages/view/src/view.ts
  - packages/server/test/guard-route.test.ts
supersedes: none
---

**What.** A background adoption pass is the server's own act: its events are attested surface `server`, method `background`, actor the store's owner, no issuer or subject. The loop starts outside any request's context (`outsideRequest`) and each pass enters its own (`backgroundAttestation`). The store's owner sees such events attested, badge "server"; anyone else sees them withheld or not at all. ADR 0066's amendment of 2026-12-13 records it.

**Why.** Adoption used to run inside a read and carry its requester's attestation. Off the route, a pass would otherwise be unattested, or credited to whoever's request started the loop. Naming it the server's makes the change visible on the timeline rather than silent. The columns are text, so no migration.

**Result.** A test starts the loop inside another person's request and finds every row attested as the server's, never that caller's.

**Consequence.** A read that still adopts (`POST /read`) attests as before.
