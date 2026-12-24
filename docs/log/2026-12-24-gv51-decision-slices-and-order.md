---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/principal.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** The reach is read as two seeks (the member scopes' columns ordered by id, the granted rows by the grant index) merged in code-unit order, in place of GV3's one union. A handle keeps each scope's columns as a slice valid for one epoch, dropped when it moves; slices count against the row bound apart from snapshots. A binary search finds an id.

**Why.** Slices need the scope rows apart. Code-unit order equals ORDER BY id on both backends for item ids, which the schema holds to UUIDs (ASCII; SQLite compares bytes, Postgres under COLLATE "C"); a list out of that order is mapped once, never searched. Slices are not carried: carries make builds rare.

**Result.** Both new statements are planned as seeks before and after ANALYZE on both backends; the union is no longer run.

**Consequence.** A build runs two statements where it ran one.
