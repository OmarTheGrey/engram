---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/knowledge-landings.test.ts
supersedes: none
---

**What.** The property test's first runs failed twice: its coverage guard found no writer refusal in 40 runs, and once tuned, a flipped owner refusal was flagged as `class` where `review` was expected.

**Why.** The generator rarely had a non-owner rewrite a shared item before reviewing it; and the test built the flipped promotion without the plane's class change (an episodic item promoted becomes semantic), so the oracle saw an episodic item in the team.

**Result.** Ids narrowed to three, rewrites keep the owner more often, reviews are asked more often, 150 runs; the flipped version is built as `evaluatePromotion` builds it. Then it passes with every guard met.

**Consequence.** The oracle was right both times; the test was wrong.
