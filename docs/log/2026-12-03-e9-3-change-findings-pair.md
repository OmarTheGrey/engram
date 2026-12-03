---
date: 2026-12-03
author: claude-agent
type: change
card: E9.3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/test/unit/plane/findings.test.ts
  - docs/decisions/0055-lint-findings-as-a-projection.md
supersedes: none
---

**What.** `findingsOf` records a pair finding's other side and the version the lint read of it, answers it on an allowed change to either side, and restates it only by a later finding on the same pair.

**Why.** A supersede writes the earlier side, which the projection did not count as an answer, and a second contradiction of one item restated the first though it named another pair.

**Result.** Five new tests pass beside card E8.7's fifteen; POST /findings answers the same shape (`other_item_id` and `other_version` are stripped from `OpenFinding`). Mutants M1 and M2 were killed.

**Consequence.** The amendment to ADR 0055 of 2026-12-03 states it.
