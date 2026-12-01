---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/ceiling.test.ts
supersedes: docs/log/2026-12-01-e2-20-failure-ceiling-property-vacuous.md
---

**What.** The first ceiling property drew two random policies and asserted a widening whenever the candidate decided more openly. It passed with the confidence-floor check and the unattested-floor rule each removed.

**Why.** Two random policies almost always differ elsewhere, and the premise held on 3 of 2,000 draws.

**Result.** It was rewritten as one dimension per test, with focused requests and each dimension required to be exercised. The superseded entry said 28 dimensions; there were 29 (review E2.20-12). After the review it has 40 dimensions over eight deciders, 42 tests with the injection-weight and narrowing tests, about 9 s. It fails on 18 against the pre-review diff.ts.

**Consequence.** A new ceiling dimension needs a row in DIMENSIONS and, where it has one, its decider in OPENER.
