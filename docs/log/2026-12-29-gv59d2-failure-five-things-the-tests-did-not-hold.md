---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/approval-evidence.test.ts
  - packages/core/test/property/approval-reads.test.ts
  - packages/core/test/unit/plane/approval-moves.test.ts
supersedes: none
---

**What.** The review broke the code in five places that no test noticed.

**Why.** A waiting request on a moved item, confirmations past the 500 writes read at a time, a duplicate holding a byte order mark, sealed facts in a slot, and a promoter who holds only a grant, for whom nothing should be read. Each worked, and none was drawn or counted.

**Result.** The evidence and the slots are now held to scans over contents a digest tells apart least well, and each of the others has its case. The comparison also draws policies whose routes change, clocks that run back, evictions, changed grants, a role handed over, an import, an agent and a team's own actor.

**Consequence.** Its retention had to be set with care: a short lifetime let every item of the team expire first, and nothing was approved.
