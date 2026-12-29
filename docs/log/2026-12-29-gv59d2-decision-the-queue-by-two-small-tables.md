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
  - packages/core/src/db/migrate.ts
  - packages/core/src/plane/approval-fill.ts
supersedes: none
---

**What.** ADR 0078's migration keeps where the approval queue's events stand, and what an item said before it was rewritten, in two small tables made in JavaScript, not in indexes of the database.

**Why.** An index was designed first. On SQLite it took 13 s to build at a million events, with every writer waiting. The tables are made empty, and filled a page at a time beside the work.

**Result.** At a million events the migration takes a tenth of a second and the whole fill 3.5 s on SQLite, 5.5 s on Postgres. A server does it between requests in pages of about 10 ms. Until it is done the queue is read as before, never half one way.

**Consequence.** No act goes over the log under its lock. The number of items above a member's clearance no longer shows when they try a promotion.
