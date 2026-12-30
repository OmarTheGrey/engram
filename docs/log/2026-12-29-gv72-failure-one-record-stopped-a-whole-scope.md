---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/test/unit/plane/text-door.test.ts
  - packages/adapters/test/plane/hostile-records.test.ts
supersedes: none
---

**What.** One record in a store whose owner holds U+0000 failed every read of its scope on Postgres, by anyone.

**Why.** A read adopts the scope first, in one transaction a record, and Postgres refused that record's columns. The error ended the adoption and the read with it.

**Result.** Adoption now refuses that record alone, with one deny event, and does not repeat it at the next read. The same holds for content nested past what the plane's own check and hashes follow, up to 100,000 levels. Each adapter is tested with such records.

**Consequence.** Whoever can write a file in the folder could have done it. A line of an MCP memory file nested so failed its whole file too, and is now reported as unreadable.
