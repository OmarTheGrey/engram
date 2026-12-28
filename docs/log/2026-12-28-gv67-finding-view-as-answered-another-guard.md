---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV67
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/view-as.ts
  - packages/core/test/property/view-as.test.ts
supersedes: none
---

**What.** View as began with the viewer's plain read of the question. With guards on the index, a sentence over a files store would have shown "nothing" where the described guard returns the memory.

**Why.** Found when every caller of the read was listed for the new default.

**Result.** On a plane with the index the viewer's read is matched as a guard is. The soundness, silence and work-parity properties of view as hold under both matches, on SQLite and Postgres.

**Consequence.** A surface that says what a guard would do must match as a guard does.
