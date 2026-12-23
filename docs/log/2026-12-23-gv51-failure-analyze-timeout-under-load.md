---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/guard-plans.test.ts
supersedes: none
---

**What.** In the first full run of the core project, guard-plans.test.ts failed on embedded Postgres: "the server cancelled ANALYZE after 30000 ms" (77 seconds for the test). The run shared the machine with `make lint` in this worktree and other agents' suites.

**Why.** Load: the file passed alone straight after, 2 tests in 29.6 seconds, with nothing of this card's on its statements (no statement was added to the guard path).

**Result.** Counted as load, as the round's addendum says; the full core run's other 6,242 tests passed.

**Consequence.** None for the code.
