---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV69
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/model/replay.ts
  - packages/core/test/property/stateful.test.ts
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/unit/plane/crash-windows.test.ts
supersedes: none
---

**What.** With the card's first build, 127 of the trace replay's 226 tests failed, and with them the stateful model, the first invariant across two handles and three crash windows on each backend.

**Why.** Each harness stops a writer by an error of its own and knew the stop by that error. An offboarding stopped after its erasure now ends with the error that says what stands, the first as its cause.

**Result.** The harnesses read the cause. The invariant keeps both stops at a listing, the store's failure and the writer's. A new value in its generator moved every later draw, and the fixed seed then met no recovery, so both come from the draw that was there.

**Consequence.** Every committed trace is classed as before. The crash windows failed only in the whole suite: a card that changes an error runs it before its review.
