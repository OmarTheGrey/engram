---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW6
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/twin/profile.test.ts
  - "make test-one T=packages/core/test/unit/twin/profile.test.ts"
supersedes: none
---

**What.** Two lines of card TW6's acceptance test changed by its review fix pass: a facet section has a fourth standing, `adopted`, and a colleague over the budget is told how many of its own facts were left out (`omitted` equals its granted count) where the test expected no count.

**Why.** The review asked for the adopted standing and for `omitted`, a count only of the reader's own admitted items, to be shown to everyone; the list with reasons stays the person's.

**Result.** Every other case is as committed first; the test still checks that the colleague's answer is the same whether ungranted facts exist, and passes (9 cases).

**Consequence.** None beyond the card.
