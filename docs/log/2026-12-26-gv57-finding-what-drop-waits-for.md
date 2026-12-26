---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV57
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/bench/guard-deadline.test.ts
  - docs/tasks/GV57.md
supersedes: docs/log/2026-12-13-gv2-failure-drop-database-under-load.md
---

**What.** `DROP DATABASE` on the shared test server waits for files. Card GV2's entry named the checkpoint, and blamed `CREATE DATABASE` and two hundred connections too, neither of which was measured here.

**Why.** Eight core test files, sampled every 0.2 seconds. One DROP waited 240 seconds: 177 for a checkpoint, which took 185, 156 of them syncing 22,290 files (7 ms each; a migrated log is 122); then 52 for a ProcSignalBarrier.

**Result.** That the barrier waited on the checkpointer is the builder's reading: it was syncing the next checkpoint throughout and takes no barrier while it does, but the process id was not matched. A client that stops reading also holds a DROP, tried with a bare one; none had here. The failed gate runs were not sampled.

**Consequence.** Tests that drop databases get their own server. Slow spells of guard-harness without a DROP stay open.
