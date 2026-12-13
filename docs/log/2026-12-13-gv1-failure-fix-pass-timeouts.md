---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/cedar.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/cli/test/tui/reach.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** In the fix pass's whole project runs, seven tests hit their timeouts under machine load: in core, `cedar.test.ts` (two generated-policy properties) and `secrets.test.ts` (the backtracking admission); in the CLI, `tui/reach.test.ts` (the palette), `doctor.test.ts`, `doctor-review.test.ts` and `setup.test.ts` (one over its 15-second bound, at 15.6 seconds).

**Why.** Other agents' suites ran at the same time. None of the files touches the guard.

**Result.** Each passes run alone or one file at a time: cedar 23 tests, secrets 254, reach 55, and the doctor, doctor-review and setup files among 22 files and 457 tests run serially.

**Consequence.** None.
