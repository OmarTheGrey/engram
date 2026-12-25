---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV46
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-rls-baseline.json
  - research/configs/rls-baseline.json
supersedes: none
---

**What.** The permitted facts the guard misses are the cap's, not the policy's.

**Why.** A word match offers many items for a question about office hours or a salary, and the cap keeps 20.

**Result.** 19 of 1,709 permitted facts missed. In each the guard's list was full at 20. Those questions asked again with `node packages/bench/scripts/rls-baseline.ts --k 100` on a split of them alone: the guard returned every one of the facts, at places 21 to 46, and the exploratory policy at the same places. Those places come from a check outside the committed result, and its rows are not committed.

**Consequence.** The guard's shortfall on permitted facts here is about the ranking and the cap. None of it is an over-refusal.
