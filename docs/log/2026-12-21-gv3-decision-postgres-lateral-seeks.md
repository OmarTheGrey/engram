---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** The reach is one statement: a seek of the scope index for the reader's readable member scopes, columns only, in a `UNION ALL` with the items a matching grant names outside them. On SQLite the grant branch is a join on the grant index and the item key. On Postgres it is two lateral subqueries kept apart by `OFFSET 0`: per holder a seek of `item_grants_holder`, per grant a seek of the item key. Its count sums `item_counts` and counts the grant branch.

**Why.** The union alone planned, on Postgres without statistics, a scan of the grants and a hash join scanning the items: the planner judged a few thousand rows cheaper to scan. The lateral form is a seek whatever the statistics say.

**Result.** The plan test passes on both backends, before and after `ANALYZE`.

**Consequence.** The grant branch's text differs by dialect; `GUARD_PATH` lists both.
