---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV73
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/test/unit/plane/adopt.test.ts
  - packages/core/test/property/store-pass.test.ts
supersedes: none
---

**What.** A memory file taken away and put back was not taken in again if anyone had tried a write or a promotion under its id meanwhile, though each was refused.

**Why.** Adoption brings back what it retired itself, and told that by the last event naming the id. A stranger's refusal was the last.

**Result.** It is told now by the last allowed change. The store comparison draws a stranger's attempts.

**Consequence.** A refused file is still judged again after any write under its id. That was changed too at first, and 93 of the commit protocol's traces no longer replayed: its model judges again, so the change went back.
