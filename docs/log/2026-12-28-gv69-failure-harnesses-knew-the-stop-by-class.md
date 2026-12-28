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
supersedes: none
---

**What.** With the card's first build, 127 of the trace replay's 226 tests failed, and with them the stateful model and the first invariant across two handles.

**Why.** Each harness stops a writer by an error of its own and knew the stop by that error. An offboarding stopped after its erasure now ends with the error that says what stands, the first as its cause.

**Result.** The harnesses read the cause. The invariant's stop at a listing moved to the log's next step, since a store that only fails a listing no longer stops an offboarding. All pass, and every committed trace is classed as before.

**Consequence.** Only tests changed for it, but the error is now used only when something was erased. A caller that tells failures apart by class finds the first in `cause`; a lost log keeps its own class.
