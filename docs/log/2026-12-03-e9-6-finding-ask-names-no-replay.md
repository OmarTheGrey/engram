---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.6
chapter: limitations
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/policy/promotion.ts
  - packages/core/test/unit/plane/procedures.test.ts
supersedes: none
---

**What.** In a scope that requires review, an owner's passing presentation asks with the reason "evidence met (validated)", naming neither the counts nor the replay's sha256.

**Why.** Found testing the queue's records: `askReview` drops the record that an allow and a deny state.

**Result.** A reviewer sees from the log that a replay passed, not which one; the page then shows "no replay presented yet" for its record.

**Consequence.** A backlog row; changing the reason moves no registered result, since no registered preset routes procedures to review, but it is core's text.
