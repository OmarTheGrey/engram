---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
supersedes: none
---

**What.** In the full run of core's unit tests, two tests failed: guard-plans on Postgres (the server cancelled ANALYZE after 30 seconds) and secrets' admission timing (a 30-second test timeout).

**Why.** Other agents' suites shared the machine; both depend on elapsed time.

**Result.** Rerun alone, both pass (2 files, 256 tests).

**Consequence.** Load, not a defect.
