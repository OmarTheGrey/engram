---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV46
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/rls-baseline.json
  - packages/bench/src/rls/baselines.ts
  - docs/research/preregistration.md
supersedes: none
---

**What.** The full row-level-security arm stays, exploratory and deciding nothing. Decided by the orchestrating session under the lead's delegation, after the independent review.

**Why.** It is an arm, not a benchmark, a method or a test, so AGENTS.md's rule on unregistered ones does not bar it. It was committed (6b66fc33a) before any probe of the test split was scored. Dropping it would flatter the guard.

**Result.** Every place that quotes it calls it exploratory: the claim's own sentence, the register's labels, the findings and the result's `beyond_e4`.

**Consequence.** It is never quoted as E4's outcome.
