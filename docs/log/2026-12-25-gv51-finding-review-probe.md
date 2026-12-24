---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV51
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/src/items.ts
supersedes: none
---

**What.** The final review's probe: twelve seeded SQLite runs of 120 steps each, three actors with overlapping scopes, writes, moves, retirements and grant changes, under the carry on, the carry off and snapshots off, each with and without a 15-row bound. After every step each actor's `resolvePrincipal` reach equalled `reachRows` byte for byte, and guards and reads were byte-identical across the three logs.

**Why.** The reviewer's own check of the carry and the slices, beyond the branch's property test.

**Result.** No divergence found. The probe was the reviewer's and is not committed; the committed check stays `principal-snapshot.test.ts`.

**Consequence.** None.
