---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/batch.ts
  - packages/core/test/unit/plane/batched-commit.test.ts
supersedes: none
---

**What.** Defaults `max_wait_ms` 2 and `max_size` 32 (at most 1,000 ms and 256). A batch is decided at one snapshot, so one reach epoch, and commits in order of the time each guard asked for, stable in arrival order. The check is conservative: any event but a read since the snapshot's head, or a read that moved an access time, sends the whole batch back; each guard is then decided by the single path, in that order; no stale decision is released.

**Why.** The lead's words of 2026-12-13 (close the open questions). 2 ms keeps the first caller's wait far under the 50 ms level; 32 covers 20 guards a second many times over. Judging by op needs one index seek; a finer test belongs to GV51.

**Result.** Each answer equals the single path run serially, event for event, on both backends.

**Consequence.** GV7's deadline bounds the window.
