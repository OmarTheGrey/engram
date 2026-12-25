---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** At the merge step the core project's full run (6,512 passed) failed two Postgres tests: guard-plans.test.ts, whose ANALYZE the embedded server cancelled after 30 seconds, and guard-harness.test.ts's tiny Postgres run, which passed its 300-second timeout.

**Why.** Machine load: other agents shared the machine, and the full project runs its Postgres files beside each other.

**Result.** Each file run alone passed (2 of 2 and 33 of 33). No code changed.

**Consequence.** Load, not the card; logged once, as the brief asks.
