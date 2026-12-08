---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/review.test.ts
  - packages/cli/test/tui/parity-surfaces.test.ts
supersedes: none
---

**What.** On the rebased branch the CLI project failed 14 tests in one run of the surfaces' projects: 13 timed out at 30 seconds and one hook parity case got no exit code from its child process (`doctor.test.ts`, `doctor-review.test.ts`, `grants-facet.test.ts`, `hook-hook2.test.ts`, `import-export.test.ts`, `operator-key.test.ts`, `review-verification.test.ts`, `review.test.ts`, `tools.test.ts`, `twin-interview.test.ts`, and `tui/actor-switch`, `tui/parity-surfaces`, `tui/parity`, `tui/rerun`).

**Why.** Other cards' builders ran their suites on the machine at the same time; none of the failures named card TW16's code.

**Result.** The 14 files, run alone, passed: 254 tests.

**Consequence.** None.
