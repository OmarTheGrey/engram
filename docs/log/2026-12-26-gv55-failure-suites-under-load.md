---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV55
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/server/test/leakage.test.ts
  - scripts/test/core-determinism-rule.test.ts
supersedes: none
---

**What.** In the first whole runs five tests hit their own time limits: three of guard-harness (300 seconds), secrets' admission timing and leakage's denied-id comparison (30 seconds each). A sixth failed for cause: core-determinism-rule pins the lines of the transport's clock readings, and the first version of the wait added two.

**Why.** Other cards' suites shared the machine. Windows logged no hold of the disk over 30 seconds that night.

**Result.** Each file passes alone at its unchanged limit; secrets and leakage needed a second try alone. leakage runs on SQLite, which the card does not touch, and passes alike on the code before it. The wait was then given the call's own two readings, and since the review a monotonic clock, for which claim C44's words and row changed.

**Consequence.** None for the code.
