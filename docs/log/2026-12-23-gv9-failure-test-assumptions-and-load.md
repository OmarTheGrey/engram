---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV9
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/schema-v2.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/runner/test/b3.test.ts
supersedes: none
---

**What.** Four failures on the way. The first draft of schema-v2.test.ts wrote a grant with no expiry, which the gate denies (ADR 0021), and counted `items_label` in `pg_indexes` across every schema of the shared embedded cluster. Two GV3 tests and one digest test expected migration 14 alone. Under the machine's load, `guard-harness.test.ts` (Postgres) and `b3.test.ts` timed out at 300 seconds in full project runs.

**Why.** Test assumptions, and several agents on one machine.

**Result.** The grant has an expiry, the count reads `current_schema()`, the three tests expect 14 and every later migration. Both timed-out files pass alone (39 and 13 tests).

**Consequence.** None for the code.