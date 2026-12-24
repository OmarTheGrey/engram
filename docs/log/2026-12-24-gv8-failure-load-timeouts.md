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
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** In the full run of core's unit tests, two tests failed: guard-plans on Postgres (the server cancelled ANALYZE after 30 seconds) and secrets' admission timing (a 30-second test timeout). In the server project's run, noninterference.test.ts on Postgres failed when an append got no answer within 35 seconds.

**Why.** Other agents' suites shared the machine; each depends on elapsed time.

**Result.** Rerun alone, each passes (core: 2 files, 256 tests; server: noninterference.test.ts, 50 tests).

**Consequence.** Load, not a defect.
