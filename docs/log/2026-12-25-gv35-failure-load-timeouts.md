---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/property/delegation.test.ts
  - packages/core/test/unit/plane/guard-work.test.ts
  - packages/cli/test/doctor.test.ts
  - packages/server/test/noninterference.test.ts
  - scripts/test/check-claims.test.ts
supersedes: none
---

**What.** Every whole project run of core, server, cli and scripts failed on time limits: core 12 tests, then 11 in other files; server 2; cli 28 of its 29; scripts 1. One `make test-invariants` passed its 115 tests and exited 2 on EBUSY, removing the embedded Postgres folder at close.

**Why.** Machine load: up to ten cards ran suites at once. Core's second set of failures shared only guard-harness.test.ts with its first, and each was a Postgres call or a test past its limit, no assertion.

**Result.** At one commit, each file that failed core's second run passed alone at its unchanged limits, delegation's 30 tests included, as did doctor and doctor-review. No limit was raised.

**Consequence.** Heavy suites go through the shared queue. The cli's twenty-ninth failure was no load: see the entry on the expired key.
