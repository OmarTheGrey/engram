---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** At the merge step, the whole `@engram/core` project had one failure: `guard-plans.test.ts`, on embedded Postgres, where the server cancelled `ANALYZE` after 30,000 ms (`DbTimeoutError`), with other agents' suites running on the machine.

**Why.** Load: the file passed alone straight after (2 of 2), and the project's other 235 files passed (6,310 tests).

**Result.** Not a defect of the card; no change made.

**Consequence.** None. A later card may raise that statement timeout for `ANALYZE` in the plan test only, if it recurs.
