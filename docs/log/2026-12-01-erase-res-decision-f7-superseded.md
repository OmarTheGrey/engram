---
date: 2026-12-01
author: claude-agent
type: decision
card: ERASE-RES
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0010-retention-retires.md
  - packages/adapters/test/plane/rv4-review.test.ts
supersedes: docs/log/2026-11-28-e1-7-decision-f7.md
---

**What.** Card E1.7's decision to keep E18-F7's rule (refuse without a purge at a moved store's new location) is superseded: adoption deletes there a record under an erased id holding the erased content.

**Why.** That decision kept the rule only because the RV4 review's I-1 test asserted no delete at the new root; the review's concern was an erasure proving nothing deleted, which the kept hashes still answer. The bytes under the erased id are what the erasure owed, and the model purges them.

**Result.** I-1's test now expects that file deleted and the four re-keyed Claude Code files kept; the trace replay's two F7 scenarios replay to their end.

**Consequence.** E18-F7 moves to `replay.ts` FIXED.
