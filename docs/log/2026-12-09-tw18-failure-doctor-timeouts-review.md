---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/doctor-review.test.ts
supersedes: none
---

**What.** In the fold review's gates the CLI project's first whole run failed two tests at their 30-second limit: `doctor.test.ts` ("passes every check with no log yet") and `doctor-review.test.ts` ("an empty file stays 0 bytes"). Neither touches card TW18's code.

**Why.** The doctor spawns processes and runs every check; straight after the core project and the 800-run delegation property, under load, the two passed their limit. The review met the same doctor timeout.

**Result.** The two files alone pass (57 tests), and the whole CLI project's second run passes (1,738 tests).

**Consequence.** The doctor's tests run apart from a deep property run.
