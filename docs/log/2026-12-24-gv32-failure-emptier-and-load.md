---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV32
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The full core run failed six tests, the server run one. One was this card's: `backends.test.ts`'s emptier test fills one row in every table a migration made, and migration 19's table had none. Five timed out under load, about seven other agents sharing the machine: `guard-harness.test.ts` (Postgres), `guard-plans.test.ts` (Postgres ANALYZE cancelled at 30 seconds), `cedar.test.ts`, `secrets.test.ts` and `noninterference.test.ts` (Postgres). `make lint-docs` first failed on two entries over 150 words.

**Why.** A new table must be filled by that test, by design; the rest is load.

**Result.** The test now fills a `governance_heads` row. Each timed-out file passes alone, exit 0: the four core files together (284 tests), the harness (33), noninterference (50). The entries were shortened.

**Consequence.** None for the code.
