---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW42
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/dogfood-report.test.ts
supersedes: none
---

**What.** The PR added the rule `engram/promote/person-content` but not to `ENGRAM_RULES` in `packages/core/src/dogfood.ts`, the list the dogfood report counts violations by; `dogfood-report.test.ts` ("every engram/ rule id core names is on the list") failed with it missing, which the PR's gates did not run.

**Why.** The review ran the core project whole.

**Result.** The rule is listed after `engram/promote/owner-person`; the test fails without the line and passes with it (60 of 60).

**Consequence.** A new rule id needs its line in the dogfood list; running the core project whole catches it.
