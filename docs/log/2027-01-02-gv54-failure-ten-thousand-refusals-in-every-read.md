---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV54
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/src/plane/store-marks.ts
  - packages/server/test/refused-records.test.ts
supersedes: none
---

**What.** With 10,000 refused files every read by the store's owner answered with 4.4 MB and printed a line for each.

**Why.** The list had no end, and it is given at every read, not once. The review found it.

**Result.** The answer holds the whole count, the count by rule, the first fifty by id and how many more. At 10,000 it is as long as at 60, but for the digits of its counts. The rule is kept in the mark, so counting reads no event.

**Consequence.** The first read of such a folder still names each file it judges, once.
