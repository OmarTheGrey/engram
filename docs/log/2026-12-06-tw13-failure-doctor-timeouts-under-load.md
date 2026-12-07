---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW13
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/doctor-review.test.ts
  - packages/cli/test/operator-key.test.ts
supersedes: none
---

**What.** The whole CLI project (`pnpm exec vitest run --project @engram/cli`) failed three tests by the shared 30-second timeout on card TW13's branch: `engram doctor` passing every check with no log, an empty file staying 0 bytes, and the operator key reported as none configured.

**Why.** Each runs `engram doctor`, which starts processes and opens the log, on a machine where other agents ran their suites at the same time; nothing the card changed is on that path.

**Result.** Run alone, `test/doctor.test.ts` and `test/operator-key.test.ts` pass (57 tests) and `test/doctor-review.test.ts` passes (13); the rest of the project passed, 1,603 tests.

**Consequence.** None; recorded once, as the brief asks.
