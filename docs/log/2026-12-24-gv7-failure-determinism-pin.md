---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - scripts/test/core-determinism-rule.test.ts
  - packages/core/src/db/postgres.ts
supersedes: none
---

**What.** The scripts project failed one test: the core determinism rule pins the lines of the Postgres client's two Date.now calls (250 and 268), and the bounded begin added above them moved both by nineteen lines.

**Why.** The pin reads each file to its end by line number, on purpose.

**Result.** Moved to 269 and 287; the scripts project passes (61 files).

**Consequence.** None: the calls are the transport's backstop, unchanged.
