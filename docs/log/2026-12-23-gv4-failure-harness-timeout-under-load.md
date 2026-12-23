---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** In the fix pass's full run of the core project (224 files), one test failed: `packages/core/test/bench/guard-harness.test.ts`, "the harness, run tiny > on postgres", timed out at its 300-second limit; the other 6,075 passed. Run alone with `make test-one`, the file passed, 33 tests in 111 seconds, exit 0.

**Why.** Machine load: other agents ran their own suites on the same machine at the time, and the harness's Postgres run is the slowest test in the project.

**Result.** Logged once, as the round's convention asks; no change to the test or its limit.

**Consequence.** None for the card; a run under load may time out there again.
