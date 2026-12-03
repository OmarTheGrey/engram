---
date: 2026-12-03
author: claude-agent
type: change
card: E8.7
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/findings-review.test.ts
  - packages/core/src/plane/lint.ts
  - packages/core/src/plane/findings.ts
supersedes: none
---

**What.** Tests for the three behaviours the verification sweep found untested: a run record names no model lint when no lint model ran; add provenance is judged at the less trusted kind (a model item where the policy no longer takes model is refused); a user's retire of an agent's item records it model-kind.

**Why.** Verification finding V-2 (surviving mutants V9, V14, V17).

**Result.** Each mutant now fails its test, and the V-1 and V-3 mutants fail theirs (5 of 5 killed); the core findings suites pass 34 of 34.

**Consequence.** Nothing else.
