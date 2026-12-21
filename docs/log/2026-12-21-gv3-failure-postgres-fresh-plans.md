---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** Rewriting the reach as a union of the scope seek and a grant join was not enough on Postgres without statistics. At about 3,300 items and as many grants, the planner, estimating from table sizes alone, scanned `item_grants` for the holder list and hash joined a scan of the items; the reach's count did the same. After `ANALYZE` both were seeks. The first plan test also flagged `max(seq)`'s index read under a Limit and the partial index of undigested rows, neither a table scan.

**Why.** Eleven holders (the reader's id and its prefixes) at the default selectivity look like a large share of a table the planner believes small.

**Result.** The grant branch became lateral seeks on Postgres; the plan test accepts an index read under a Limit and the partial index, each named in it.

**Consequence.** A fresh Postgres log plans as an analysed one.
