---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV73
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/approval-events.ts
  - docs/decisions/0078-the-approval-queue-by-index.md
supersedes: none
---

**What.** The rows that said which item each promotion's own came from are read by nothing since this card.

**Why.** They found promotions by lineage, which no longer closes a request. The promotion that made a new version is the event before its source's retirement.

**Result.** They are still made, one insert for each promotion, because a log's check compares the table with a replay. Dropping them needs a migration, and the round's numbers are given out.

**Consequence.** In the backlog, for the next migration that touches the table.
