---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/cli/src/serve.ts
  - packages/core/test/bench/guard-harness.test.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** Card GV53's final review, at 73721810b, found nothing blocking and left these points.

**Why.** No defect is passed on without a card.

**Result.** (1) doctor gave an in-memory log ok while the milder normal warns: fixed at the merge step (gv53-change-memory-warns). (2) `engram serve`'s startup line reads the `--durability` flag, so it says nothing of a Postgres database set to `synchronous_commit = off`. (3) `--durability full` sets nothing there, and the flag's help does not say so. (2) and (3) are card GV54's item 12. (4) Cards GV30, GV32b and PC19 did not point back at the triage rows they take: each now does. (5) The whole core project still fails guard-harness.test.ts's Postgres run at 300 s, GV54's item 11; it passes alone. The review reran the log test the last whole pytest failed, with seven related files: 412 passed.

**Consequence.** Card GV54 takes every point left open here.
