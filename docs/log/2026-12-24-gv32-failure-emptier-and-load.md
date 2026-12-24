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
  - packages/core/test/unit/log/attestations.test.ts
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** Full runs failed five core test files, one server file and one CLI file. One was this card's: `backends.test.ts`'s emptier test fills a row in every table a migration made, and migration 19's had none. Six timed out under load, about seven other agents sharing the machine: `guard-harness.test.ts` and `guard-plans.test.ts` (Postgres ANALYZE cancelled at 30 seconds), `cedar.test.ts`, `secrets.test.ts`, `noninterference.test.ts` and `doctor.test.ts`; in the final review, `attestations.test.ts` (Postgres) and `delegation.test.ts` (the run's limit). `make lint-docs` first failed on two entries over 150 words.

**Why.** A new table must be filled by that test, by design; the rest is load.

**Result.** The test now fills a `governance_heads` row. Each timed-out file passes alone, exit 0: the four core files together (284 tests), the harness (33), noninterference (50), doctor (45), attestations with the two guard files (61), delegation (30). The entries were shortened.

**Consequence.** None for the code.
