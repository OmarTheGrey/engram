---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/rv6-endpoints.test.ts
supersedes: none
---

**What.** The test's rule for a `cheapest-standard` pin now takes the maker's own qualifying endpoint first, as the registered rule does: a pin is wrong when the maker lists an endpoint that honours seed and every sent parameter on a standard tier and the pin is not one of them.

**Why.** The review found the amended rule's check skipped the registered rule's first step.

**Result.** The synthetic listing now adds a maker's flex endpoint and one lacking a parameter (neither counts), then a dear qualifying one (the pin must be it). DeepSeek lists no endpoint for Flash and Z.ai's GLM-5.3 endpoint does not honour seed, so both pins stand; the file passes, 36 tests.

**Consequence.** None for today's pins.
