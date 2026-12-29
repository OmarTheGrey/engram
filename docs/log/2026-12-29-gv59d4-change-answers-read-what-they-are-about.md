---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/reached.ts
  - packages/core/test/property/whole-log-answers.test.ts
  - packages/core/test/unit/plane/answer-plans.test.ts
supersedes: none
---

**What.** Findings, conflicts, a source's lineage, the scope list, supersession plans, why-not and lints are read by the indexes, where each read every event or every item.

**Why.** Part d of the card: work bounded by what is returned.

**Result.** On the baseline's world, before and after in turn (commands in `docs/tasks/GV59.md`): findings 973 ms and 1.7 ms, conflicts 1,117 and 1.6, lineage 1,347 and 31, sources 147 and 9, a lint 844 and 16, resolving a finding 1,877 and 121. Answers equal the code before over generated logs, on both backends. Rows and statements do not grow with scopes the asker does not read, nor with items kept from it by a withhold or clearance.

**Consequence.** `/scopes`, `/explain-absent` and `/supersede` on a files store still take 13 to 60 seconds: the store's check and search, which are GV59d3's.
