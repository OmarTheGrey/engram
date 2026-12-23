---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/noninterference.test.ts
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/review-verification.test.ts
supersedes: none
---

**What.** Failures under the machine's load, with four other agents at work. In `make test-invariants` the server's noninterference test passed all 50 tests, then exited 1: the embedded Postgres folder could not be removed (`EBUSY`, rmdir) and two Vite servers did not close in 10 seconds. In the first full CLI run, three tests of `doctor.test.ts`, `operator-key.test.ts` and `review-verification.test.ts` timed out. In the core project, `guard-harness.test.ts` on Postgres timed out at 300 seconds.

**Why.** Teardown and subprocess timing on Windows under load; none touches this card's code.

**Result.** Each passed alone: the noninterference test again (50 of 50, exit 0), then the CLI's step of the invariants (3 of 3), the three CLI files together, and the guard harness (33 of 33, 107 seconds).

**Consequence.** None.
