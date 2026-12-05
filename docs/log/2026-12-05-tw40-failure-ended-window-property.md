---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/consent.test.ts
supersedes: none
---

**What.** After F8 the consent property test failed: fast-check generated a declaration whose window ended before the call (seed -407355266) and the plane now throws.

**Why.** The property's oracle predated the refusal of an ended window.

**Result.** The test now expects an `InvalidCallError` naming the end for such a step, with no event appended, and counts it as a refused declaration; 83 consent tests pass in core.

**Consequence.** None beyond the test.
