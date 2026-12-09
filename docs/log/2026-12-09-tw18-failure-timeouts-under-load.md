---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/doctor-review.test.ts
supersedes: none
---

**What.** Under machine load (several builders' gates at once), CLI tests timed out at 30 seconds: `doctor-review.test.ts` in the review's run and in the fix pass's first full CLI run, and `operator-key.test.ts` in that run too. Neither touches card TW18's code.

**Why.** Each spawns processes and runs the doctor's checks; under load they pass the 30-second limit.

**Result.** Run alone, both files pass (26 tests); the full project's later run passed.

**Consequence.** Heavy gates run one at a time, in the foreground.
