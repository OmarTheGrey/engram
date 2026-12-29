---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/approval-events.ts
  - packages/core/test/unit/plane/approval-tables.test.ts
supersedes: none
---

**What.** A list of approvals could be short once, when another process rebuilt the log from a snapshot or gave it a new digest key between two of its statements.

**Why.** Whether the tables answer for the whole log was asked before the first statement alone, and the statements are not one snapshot.

**Result.** It is asked again after the last, with the projection's generation, which every rebuild moves, so tables emptied and filled again between are seen too. An answer read meanwhile is read again from the log. The same holds for who confirmed an item.

**Consequence.** One small statement more an answer, which on Postgres is a round trip.
