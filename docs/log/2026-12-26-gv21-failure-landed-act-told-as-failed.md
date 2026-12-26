---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/promote.ts
  - packages/core/src/plane/write.ts
  - packages/core/src/db/landed.ts
  - packages/server/test/after-commit.test.ts
supersedes: none
---

**What.** The third review: a promotion committed, the connection went while its answer was being shaped, and the batch entry read `failed: the connection to the log's database was lost, and it was not committed`. The log held the promotion.

**Why.** A method that reads the log after its commit throws the read's error, which knows nothing of the commit. The same shape stood in `write` and in most acts of several steps.

**Result.** `write` and `promote` read their answers before the commit. Every plane call and served request knows which of its events committed, and the error names them as standing. A test asks every route and loses the connection after its first and after its last commit: 99 wrong answers before, none now. It also found an erasure's report holding the database's address.

**Consequence.** A new route is held to it by the kit's request table.
