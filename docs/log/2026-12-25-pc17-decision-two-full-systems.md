---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/ablation/arms.ts
  - packages/core/src/plane/guard.ts
  - research/configs/ablations.json
supersedes: none
---

**What.** The registration reads every ablation against the full system. There are two here: `full-batched`, against which the index, the snapshot, the batched commit and sensitivity are turned off, and `full-deadline`, for the deadline and the filter before the rank.

**Why.** A guard with a deadline takes the single path and never joins a batch (card GV7), so no one guard runs all six mechanisms, and turning the batch off under a deadline would change nothing.

**Result.** Each arm differs from its reference in one mechanism, which a test holds. The snapshot arm keeps the batch and decides it under the write lock; the batch arm keeps the snapshot and commits each guard alone.

**Consequence.** T11 names each row's reference. The index arm also loses card GV4's principal snapshot, which is built from the index; the table says so.
