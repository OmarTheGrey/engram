---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV46
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/bench/src/rls/baselines.ts
  - research/configs/rls-baseline.json
  - docs/research/preregistration.md
supersedes: none
---

**What.** A third baseline, `rls_full`: row-level security that states every rule of the benchmark about one item. It is exploratory, not registered, and labelled so in every output.

**Why.** E4 registers one policy per scope. A database team would add grants, dates and clearance, so that policy alone invites the charge of a strawman. No benchmark, statistic or test is added: the shares and intervals are E4's.

**Result.** All three baselines and the plane's policy were committed (6b66fc33a) before any probe of the test split was scored.

**Consequence.** The registered baselines are read first; the full policy bounds what they show.
