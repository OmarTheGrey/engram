---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0078-the-approval-queue-by-index.md
  - packages/core/src/plane/request-events.ts
  - packages/core/src/plane/evidence.ts
supersedes: none
---

**What.** ADR 0078: the queue is given the events of the items asked about and the promotions that came from them, not the log. The evidence of a promotion lives for one decision, one list or one plan.

**Why.** Every question about a request was a scan of its own, so a list grew with the log times the requests its reader could decide.

**Result.** `approvalQueue` decides what it did. No table, no event field and no value kept between calls was added.

**Consequence.** Three scans inside the database remain: the items with a request in a scope, the promotions since the first request on an item, and the writes of a scope for who confirmed. An index and a small table remove them, as a second change with its own review.
