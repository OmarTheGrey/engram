---
date: 2026-12-28
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/text-index.ts
  - packages/core/test/property/guard-hits.test.ts
  - packages/core/test/unit/plane/guard-hits-work.test.ts
supersedes: none
---

**What.** A guard on the text index resolves no reach and keeps no snapshot. It judges what its index gives by each item's own row, and reads whole only what it returns.

**Why.** Its cost grew with what its asker could read, and any write made it pay again.

**Result.** Rows a guard are 39 at 1,000, 10,000 and 100,000 items in reach alike; after a write they were 1,050, 10,050 and 100,050. Statements fell from 27 to 24. On Postgres an asker's guard after a write takes three round trips. Answers, events and explanations equal those of the guard before, frozen in the test tree, byte for byte on both backends. Pilot-run code edited: `plane/read.ts`, `items.ts`, `plane/text-index.ts`; plain reads run the statements they ran.

**Consequence.** ADR 0076. The snapshot serves plain reads and guards without the index.
