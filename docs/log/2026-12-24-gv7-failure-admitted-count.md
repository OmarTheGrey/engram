---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/read-reason.ts
  - packages/core/test/property/deadline.test.ts
  - packages/core/test/property/read-reason.test.ts
supersedes: none
---

**What.** The review's first finding. A guard over a retriever's five ids, its rank stopped after one, recorded "5 ids proposed, 1 admitted" while the filter admitted all five (0 filtered): under a deadline the candidates clause took the ranked list's length, so the record made admission depend on the deadline.

**Why.** One array served as both the ranked and the admitted list, and the thirteenth property never checked that clause.

**Result.** The clause now carries the filter's count. parseReadReason compares what a deadline guard returned or cut with the deadline's ranked count, never more than admitted. The property checks admitted equals candidates less filtered and the whole guard's count, with a stated example (five ids, rank cut) and a vacuity guard; it failed first (1 against 5) on both backends, then passed.

**Consequence.** None beyond the fix.
