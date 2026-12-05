---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** The interview reads its own narrowed read, not the profile, and places each answer by the class the log gives it.

**Why.** Review findings 2 and 8: the profile's budget could leave answers out, so they were asked and written twice; and held candidates were taken as the person's whatever made them.

**Result.** `interviewWithin`: the person's scope and own items, semantic, origins and held candidates, no budget. A narrowed read asking for both now gives the held candidates' origins too (`read.ts`), so `classOf` places a model's held answer as a guess. Tested with 110 facts of 2,000 characters each.

**Consequence.** A read limit (`retrieval.limit`, set by research runs only) could still cut; no workspace sets one.
