---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/evaluate.ts
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** The first build's retired-content map looked contents up one at a time, but the relearning rule asked its size first (`retired.size > 0`), and the size computed the whole map: every model, compaction or tool write read and hashed every active and retired body of its scope, the cost card GV3 set out to remove.

**Why.** A lazy map honoured the size through the whole map; the rule's caller was not changed with it.

**Result.** Found while adding a model's write to the plan test. The rule now looks the one content up (an empty map holds none, so the decision is the same); mutant I2's find string follows it.

**Consequence.** A model's write asks the head's key and the digest index, two statements, where the size had asked one that read the scope.
