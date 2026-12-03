---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/diff.test.ts
supersedes: none
---

**What.** Three expectations of the first unit tests were wrong: the sides held 5 readable items, not 4, and a seq point's diff added 2 items, one of them withheld.

**Why.** The test's history was counted by hand without the item granted to eve, which is in the scope, and without item 6, whose window was open at the seq point's head (16 October) and is closed now.

**Result.** The expectations were corrected to what the history holds; the withheld addition is now asserted, which shows the timeline rule on an added item.

**Consequence.** None for the code.
