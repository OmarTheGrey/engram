---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/test/property/invariants.test.ts
supersedes: none
---

**What.** With card GV59d3 in place the two-handle walk of invariant 1 no longer met a single withdrawn adoption, and failed its own floor.

**Why.** Adoption awaited its look at the store even when the store has nothing to say. That is one more turn of the event loop, so the seeded schedule interleaved the handles differently. No rule was broken, but a store without marks was meant to run exactly as before.

**Result.** Adoption and search now skip that step for such a store, and the walk passes under its own seed with no change to it.

**Consequence.** Behaviour as before includes the number of awaits: the floors on what a walk met are what showed it.
