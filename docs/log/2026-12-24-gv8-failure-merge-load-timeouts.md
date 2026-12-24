---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/property/cedar.test.ts
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** At the merge step, core's whole vitest project on the rebased head failed four tests of 6,397, each a timeout: guard-plans on Postgres (the server cancelled ANALYZE after 30 seconds), the Cedar property with duplicated rules, the secrets admission timing and the harness's tiny Postgres run (300 seconds).

**Why.** Load: the 19 runner fixture replays ran beside it, with other agents on the machine.

**Result.** Each of the four files, rerun alone, passes (2, 23, 254 and 33 tests).

**Consequence.** None for the code; logged once, as the brief asks.
