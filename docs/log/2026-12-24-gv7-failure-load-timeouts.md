---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/twin/temporal.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/test/property/cedar.test.ts
  - packages/cli/test/tui/reach.test.ts
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/review-verification.test.ts
supersedes: none
---

**What.** In whole project runs, with other agents on the machine, six tests failed on time: a five-second index build, the secrets admission's timing ratios, a generated Cedar property, and three CLI tests at their 30-second limit.

**Why.** Machine load; none touches the guard.

**Result.** Each passes run alone (the three core files together, 323 tests; the CLI files, 112 and later 70 passed). The final CLI project run met the same two CLI timeouts; rerun alone, both pass.

**Consequence.** None.
