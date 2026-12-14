---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/bench/guard.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** In the whole core and scripts run (231 files), one test failed: the harness run tiny on Postgres, whose `DROP DATABASE ... WITH (FORCE)` of a run's copy passed the Db's 30-second statement timeout on the server the suite shares. The other 6,605 tests passed; the file alone passed before and after.

**Why.** Creating a database from a template and dropping one each wait for a checkpoint, slow on a server two hundred test connections are using.

**Result.** The harness's admin handle allows five minutes per statement. `packages/core/test/bench` passes alone (4 files, 40 tests); `make test-invariants` passed (8 files, 60 tests).

**Consequence.** None for the measurement: the harness's own embedded server is idle between runs.
