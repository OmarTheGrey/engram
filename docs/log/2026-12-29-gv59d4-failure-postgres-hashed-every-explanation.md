---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/answer-plans.test.ts
  - packages/core/src/plane/disclosures.ts
supersedes: none
---

**What.** The first form of the disclosure record's statement walked the whole explanations table on Postgres.

**Why.** Its counted test passed: few rows came back. Only the plan shows a walk.

**Result.** Once Postgres had gathered statistics, its planner hashed every explanation in place of seeking each read's own. The seek is now kept apart in a lateral subquery, as the guard's statements are since card GV3. A new test plans every statement of these answers on both backends, before and after statistics. One walk is allowed there, by name and with its reason.

**Consequence.** A statement added to these answers is planned by that test without being listed.
