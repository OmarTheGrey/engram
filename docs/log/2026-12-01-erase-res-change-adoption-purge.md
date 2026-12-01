---
date: 2026-12-01
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/test/unit/plane/erasure-gaps.test.ts
  - packages/adapters/test/plane/rv4-review.test.ts
supersedes: none
---

**What.** Adoption deletes the record an erasure left under the erased id itself while it holds the erased content (found nowhere at its ref, refused by the store, or written back by a failed put-back), when no projected item holds that id or its ref.

**Why.** Adoption refused such a record but kept it (E18-F7's rule), so erased bytes stayed in the store; card X19 counted two of 200 in every run.

**Result.** `erasedRefusal` adds the purge clause and `purge: true`; the existing purge, its recheck under the lock and its quiet retry do the rest. `erasure-gaps.test.ts`: 24 tests pass on SQLite and embedded Postgres, five new or rewritten (the put-back leftover, a moved store, a store refusing for good, a transient failure, what stays kept). RV4's I-1 test now expects the Engram file under the erased id deleted from the moved folder.

**Consequence.** ADR 0010's amendment of 2026-12-01 records the rule; E18-F7 is closed.
