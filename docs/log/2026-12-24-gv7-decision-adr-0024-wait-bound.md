---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - packages/core/src/db/sqlite.ts
  - packages/core/src/db/postgres.ts
  - packages/core/test/db/contract.ts
supersedes: none
---

**What.** ADR 0024's amendment: `transaction(fn, { waitMs })` bounds the outermost wait for the log's lock. SQLite: busy timeout set before `BEGIN IMMEDIATE`, restored after it, taken or not. Postgres: `SET LOCAL lock_timeout` around the advisory lock alone, at least 1 ms, then back to the default. `DbLockWaitError` when not taken; nothing of the body runs; nested calls ignore it; a bound that is no finite time is refused.

**Why.** The lead's words of 2026-12-13, as above. The card offered a per-call busy limit or a retried try-lock; the timeout statements are one round trip and restore themselves.

**Result.** The contract suite passes on SQLite and embedded Postgres, the default wait read back after a refused bound.

**Consequence.** Every wrapper forwards the option (attest.ts, the test helpers, the bench wrappers).
