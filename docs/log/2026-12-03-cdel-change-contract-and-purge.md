---
date: 2026-12-03
author: claude-agent
type: change
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/adapter.ts
  - packages/core/src/plane/adopt.ts
  - packages/core/test/unit/plane/conditional-purge.test.ts
supersedes: none
---

**What.** The adapter contract gains `deleteIf(ref, expected)` and the capability `atomic_conditional_delete`, core defines `recordDigest`, and adoption's purge deletes through `deleteIf` with the digest of the record it refused.

**Why.** Card ERASE-RES's re-read left two windows of two store calls (probes P1 and P2): an edit made before the delete was deleted with no event, and an edit another handle adopted was lost from the store.

**Result.** The probes, written first, failed on the old purge (`deferred: 0`, the edit deleted) and pass now on SQLite and embedded Postgres (`make test-one T=packages/core/test/unit/plane/conditional-purge.test.ts`, 8 passed). Mutation: an unconditional delete in place of `deleteIf` fails 3 of them. A store without the method keeps the re-read, pinned as its known limit.

**Consequence.** Every store that can compare and delete in one step closes the window; see the per-store entry.
