---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/unit/log/projection-verify.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** Several suites failed on the shared machine for its load, nine other agents working and the processor at 100 percent. The interrupted attempt's core run lost its embedded server part way (205 failures, 136 workers that could not start). The next core run had three timeouts: two of `guard-harness.test.ts` and one of `projection-verify.test.ts`. The CLI run had eight, six of `engram doctor`, one of the palette and one of the twin screen.

**Why.** Wall-clock limits of 30 and 300 seconds. `engram doctor` run by itself took 6 seconds.

**Result.** At the final commit, eight workers a run: core one (`guard-plans.test.ts`, a 30-second `ANALYZE`), adapters one (`sealed.test.ts`), CLI one (the palette). Each file passes alone at its unchanged limit. A test of this card timed out too (dropping a database checkpoints the server); its limit is longer.

**Consequence.** Round trips and work are proved by counts, never by time.
