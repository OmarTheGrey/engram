---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/principal.ts
  - packages/core/src/items.ts
  - packages/core/test/property/deadline.test.ts
supersedes: none
---

**What.** The fix pass on the independent review, rebased on card GV8 (#364; two conflicts, guard.ts's comment and read.ts's imports, both kept). Closed: the admitted count under a deadline, the unbounded reach fallback before the lock, AGENTS.md's contradiction, rank-cut under the core pipeline, and a held-lock test on both backends. Recorded, not changed: the refill aggregate, the fetch's limit and rows read, the kit's index server. Left: the reviewer's three improvements (the deadline beside the cut's counts in the text, a why-not skill example on an index server, card GV2's recall cells).

**Why.** The review's blocking findings and its small, safe points.

**Result.** Pilot-run code edited: packages/core/src/plane/read.ts, principal.ts, items.ts, db/db.ts. Registered bytes: a read without a deadline reads no time and takes the plain transaction; make bench BENCH=gatemem replayed with zero new calls and the same predictions sha256.

**Consequence.** None beyond the fixes.
