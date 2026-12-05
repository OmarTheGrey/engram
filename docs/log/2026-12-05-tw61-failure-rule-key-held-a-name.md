---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW61
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/dogfood-knowledge.test.ts
supersedes: none
---

**What.** The first name of the new `violations.by_rule` key, `provenance_same_content`, failed the Knowledge report's printed-report test.

**Why.** That test plants names in the log and requires the printed report to hold none of them; `sam` is one, and "same" contains it.

**Result.** The key is `provenance_floor`. The test is unchanged.

**Consequence.** A fixed key of the report is checked against the planted names, as content is.
