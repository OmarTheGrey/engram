---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/test/property/stateful.test.ts
supersedes: none
---

**What.** The first `contentKindProblem` flagged a lawful log: the stateful model failed at `ENGRAM_STATEFUL_SEED=-19116893 ENGRAM_STATEFUL_PATH=19:11:3:3:3 ENGRAM_STATEFUL_REPLAY=CATCL:V`, `[tight, write(agent, live #0), write(dana, live #0), offboard(crash handover)]`.

**Why.** An offboarding redacts every copy of an erased item in the log to the same text, so the agent's `model` version and Dana's `user` rewrite in other words read as the same content once erased.

**Result.** The oracle skips a copy whose provenance ref is the erasure's (`[erased]`, named by its string): it is neither judged nor a floor. The stateful property then passed its 200 runs, and the oracle's unit case pins it.

**Consequence.** None for the plane: an erased id refuses every later write.
