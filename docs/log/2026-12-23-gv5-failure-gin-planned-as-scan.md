---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/src/plane/text-index.ts
supersedes: none
---

**What.** The first Postgres layout, the card's own: a `tsvector` column of scope-prefixed words on `item_text_rows` under a GIN index, asked with `terms @@ tsquery`. At the plan test's size (about 3,300 items) Postgres planned it as a sequential scan of the table, fresh and after `ANALYZE`, with and without `ORDER BY ... LIMIT`; only with sequential scans disabled did it take the bitmap index scan.

**Why.** At that size the planner judges reading the whole table cheaper than the GIN bitmap; a guard's statement must be an index seek on both backends (card GV3's rule).

**Result.** Replaced by a posting table keyed by (posting, item), each posting a lateral seek kept apart by `OFFSET 0`, as card GV3's reach is: planned as a seek at every size the test reaches.

**Consequence.** The postings are rows, so the residue scan reads them as any table's.
