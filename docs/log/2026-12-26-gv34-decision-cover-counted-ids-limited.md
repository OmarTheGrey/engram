---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV34
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/audience.ts
  - packages/core/test/unit/policy/audience.test.ts
  - packages/core/src/plane/guard.ts
supersedes: none
---

**What.** Two choices in the second review's fix. It proposed one verdict kept for each scope and set of live grants; the build counts instead: the ids a grant names are a run of the sorted ids, found by a binary search, less those who read the scope. And no limit is set on the actors the ids resolve to.

**Why.** Items whose grants all differ (a pattern beside one person each) would miss a kept verdict every time: the test's fourth case. A limit on actors, however worded, refuses a channel its caller cannot shorten; they are the operator's own credentials, each looked at once a call and once more for each scope it reads.

**Result.** Over 3,000 random audiences the count equals the read filter's `readableAt` asked of each member. Twelve planted defects are caught.

**Consequence.** Under the lead's delegation of 2026-12-03; the lead may overturn it.
