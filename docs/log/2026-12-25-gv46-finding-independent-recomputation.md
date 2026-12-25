---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV46
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-rls-baseline.json
  - packages/bench/scripts/rls-baseline.ts
supersedes: none
---

**What.** The independent review reproduced every returned list with code of its own, and found the measurement sound.

**Why.** The rows are the evidence; the policies and the judge were written by one hand.

**Result.** As the review reports it: every list of every path matched. Its code is not in the repository, so this entry records its report and is no substitute for `make rls-baseline`, which regenerates the result.

**Consequence.** What the review found wrong was the record, not the figures: three failure entries of this date.
