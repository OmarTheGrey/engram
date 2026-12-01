---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/core/src/policy/cases.ts
  - research/scripts/policy_cases.py
supersedes: none
---

**What.** Review E2.20-9, -11 and -12.
- POST /policy/diff took a candidate with two rules for one level, which the evaluator resolves by the first, and an option nothing builds. The decision entry claimed both routes refused the latter.
- "Each suite fails under another" passed on rule ids alone: medium's suite under strict failed 19 of 22, but only 3 on the decision.
- Three documents gave wrong counts or descriptions.

**Why.** The diff keyed rules last-wins and checked the schema only. A rule id carries the policy id.

**Result.** Both routes refuse what the loader refuses (`policyProblems`, exported from load.ts), and the diff route answers 400. Rules are keyed first-wins. Each result names its mismatches, and the suites write `{policy}`. Medium's suite under strict now fails 5 of 22, 3 on the decision.

**Consequence.** The superseding entries correct the documents.
