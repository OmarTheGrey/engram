---
date: 2026-12-06
author: claude-orchestrator
type: change
card: TW12
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/twin/grant-facet.test.ts
  - "make test-one T=packages/core/test/unit/twin/grant-facet.test.ts"
supersedes: none
---

**What.** One line of card TW12's acceptance test changed after its first commit: the rewrite between the plan and the act now carries version 2 (and a cast to `MemoryItem` for the type checker).

**Why.** A rewrite of the same id carries a version not lower than the current one (ADR 0005, decision D1); the first commit sent version 1, so the store kept version 1 and the test's own check of the new version failed before the act ran, for a reason in the test's setup, not in the card.

**Result.** Every assertion is as first committed; the test passes (4 cases), and with the version check removed from `evaluateGrantChange` the stale case fails.

**Consequence.** None beyond the card.
