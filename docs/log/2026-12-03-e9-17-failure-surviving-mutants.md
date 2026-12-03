---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/dogfood-knowledge.test.ts
  - packages/core/src/oracle.ts
supersedes: none
---

**What.** Two of eleven mutants of the new readings survived the first test run: removing source isolation, and removing the rule that a write never lands active in a review scope.

**Why.** Under the Knowledge profile org's own source rule already refuses model content, and the seeded active team write was by its owner, so the owner reading caught it.

**Result.** Two cases were added: model content landing in team under a policy whose rules admit model, and a team write landing active by a member who neither owns nor wrote it. All eleven mutants are then killed (a scripted run, each mutant restored by `git checkout`).

**Consequence.** The seeded logs alone do not separate the readings; the case tests do.
