---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/statement-cache.ts
  - packages/core/src/db/sqlite.ts
  - packages/core/src/db/postgres.ts
  - packages/core/test/db/contract.ts
  - packages/core/test/db/backends.ts
supersedes: none
---

**What.** Item 8: each SQLite handle keeps its prepared statements by SQL text in a least recently used cache of 256, cleared at close (node:sqlite finalises every statement of a closed database); each Postgres handle keeps the placeholder rewrite of each text alike. Counts are a test seam (`statementCacheStats`).

**Why.** The guard path prepared the same statements on every call (proposal 6).

**Result.** No caller can change a cached statement's settings or iterate it: the Statement exposes only run, get and all. Contract tests on both backends: reuse with the same results, a statement after an error, close, a text that does not prepare is not kept, eviction past the bound. Pilot-run code edited: `db/sqlite.ts`, `db/postgres.ts`. Registered bytes: unmoved.

**Consequence.** GV6's second connection and GV21's work untouched.
