---
date: 2026-12-03
author: claude-agent
type: change
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/core/src/policy/promotion.ts
  - packages/core/test/unit/plane/procedures.test.ts
  - make test-one T=packages/core/test/unit/plane/procedures.test.ts
supersedes: none
---

**What.** Core gains `procedureQueue` and `checkProcedure` (`plane/procedures.ts`), pure over the log with no event, and `recordInReason`, which reads back the counts and replay sha256 a promotion's reason states.

**Why.** The Procedures screens need the procedural items a member may read with what the log records of each, and a presented replay's counts and the gate's decision before anything is written; deciding either outside core would break rule 1.

**Result.** 8 tests pass: the queue's order, records, scan and drift lines; text to a user-sourced member only; an outsider sees nothing; the check's decision equals the promote event's that follows; an unreachable id answers as an unknown one; a reviewer off the approval route is refused and one on it admits. Mutation: dropping the user-source condition fails the disclosure test.

**Consequence.** The server's routes only call these.
