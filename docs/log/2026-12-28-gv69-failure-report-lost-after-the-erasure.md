---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV69
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/test/unit/plane/offboard-report.test.ts
supersedes: none
---

**What.** An offboarding of a person who was asked a question failed after it had erased, whenever the store refused a delete or no longer held a record. Card GV59a found it and holds the finding.

**Why.** The report grouped the undeleted records by store ref over every erased item, and a question holds none. The check that one is there was made for the items to delete, not for this list, and no test had both together.

**Result.** Reproduced on SQLite and Postgres in three shapes. The erasure stood, the scope stayed frozen, and a second run reported nothing left while the record was there.

**Consequence.** Fixed. The same loss was reachable by a store that cannot be listed, a put-back that fails, a receipt that cannot be made and a checkpoint that throws; each is closed with a test.
