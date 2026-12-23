---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/export.ts
  - packages/server/test/guard-spans.test.ts
supersedes: none
---

**What.** Card GV23's re-review asked whether a guard's stage timings can be lost when another request's export flush runs between the guard's append and its annotate. Closed by construction: the append is one synchronous transaction, and the route annotates before its promise chain yields, while a flush runs only in a later turn or at close.

**Why.** A buffer keeping annotations past a flush would grow with every guard whose event already left; the event loop's order already rules the race out in one process.

**Result.** The contract is written on `DecisionExport.annotate`, and a test runs a guard whose store search waits a turn while a flush is pending: its span carries all five timings.

**Consequence.** A synchronous flush inside a request would break it; the comment says so.
