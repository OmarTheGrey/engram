---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW48
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/runner/test/lint-faults.test.ts
  - packages/cli/test/registry.test.ts
  - "pnpm exec vitest run --project @engram/model --project @engram/runner --project @engram/cli --project scripts"
supersedes: none
---

**What.** Whole-project vitest runs on this branch failed tests by timeout while other agents held the machine at 100 percent CPU.

**Why.** Several cards were built on one machine at once; the review saw CLI tests time out the same way.

**Result.** In the first run, `lint-faults.test.ts` ("run.ts counts the pilot", 30 s limit) timed out and passed in the next whole run. The same run's other two failures were real and fixed: `registry.test.ts` (doctor read `ENGRAM_LOCAL_MODELS` unnamed) and `no-docker.test.ts` (CRLF line endings Python wrote into the Makefile hid its help text from the comment stripper).

**Consequence.** No timeout was raised; the gates were rerun one project at a time.
