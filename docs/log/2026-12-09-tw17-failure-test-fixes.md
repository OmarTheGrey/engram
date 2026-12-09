---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/twin-answer.test.ts
  - packages/mcp/test/twin-ask.test.ts
supersedes: none
---

**What.** Three of the card's own tests failed first for reasons in the tests: a correction written at the grant's end, a review policy that also held the workspace's own notes, and a neutraliser replacing only the first read id once the stamp named it again.

**Why.** A grant ending at the correction's time had already dropped the item; the review rule applied to the seeding writes; the stamp repeats the read id.

**Result.** The correction is written a minute earlier, the review policy applies to the answer's write alone, and the neutraliser replaces every read id. The code was right in each case.

**Consequence.** None.
