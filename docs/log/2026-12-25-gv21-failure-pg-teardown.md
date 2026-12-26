---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/embedded-postgres.ts
  - packages/core/test/db/embedded-postgres.test.ts
supersedes: none
---

**What.** `guard-plans.test.ts` run alone passed both its tests and exited 1: the teardown could not remove the embedded server's folder (`EBUSY`, rmdir). Cards TW8, TW62 and PC15 met the same and read the count instead of the exit code.

**Why.** On Windows a child of the server holds the folder for a moment after the server is gone, and the library removes it in one attempt. A first fix gave `rmSync` its `maxRetries`; a test with a process holding the folder still failed, since Node 24's `rmSync` gives up at the first refusal.

**Result.** The helper keeps the folder through the library's stop and removes it with the promise form of `rm`, ten attempts over about 14 seconds. The test fails without it and passes with it; a folder held longer still fails the run.

**Consequence.** An exit code again says what the tests said.
