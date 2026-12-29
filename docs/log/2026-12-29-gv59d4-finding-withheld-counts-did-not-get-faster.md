---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/withheld-counts.ts
supersedes: none
---

**What.** `POST /guard/withheld` takes 0.94 s where it took 1.26 s, far from its budget of 0.1 s.

**Why.** It counts every guard ever made by the words of its reason.

**Result.** Two of its three costs are gone: the items are counted from the projection's own counts, and no event is parsed. The third stays. Nearly every read in the baseline's world is a guard, so nearly every reason is still taken out of its body and matched.

**Consequence.** Only a running total helps, which is the migration this slice builds next.
