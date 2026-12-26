---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV55
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/rows-after-failure.test.ts
  - packages/core/test/db/transport.test.ts
  - docs/tasks/GV55.md
  - scripts/test/core-determinism-rule.test.ts
supersedes: none
---

**What.** The review's findings closed: rows after a failed statement (failure-rows-after-a-failed-statement); how far the shift reached, said as measured in the card, ADR 0024 and the failure entry; the deadline on `performance.now`, since a clock set forward during a late wake closed a healthy handle; card GV8's stall "very likely" the disk's; a test that the worker answers a request once, which fails without its check; what a server on a closed handle answers.

**Why.** The independent review of 97b3c3d49.

**Result.** The embedded server's log pipe was found on the way (finding-log-pipe-fills). GET /health still answers ok on a closed handle: a `Db` does not say it is closed, and card GV21 rewrites those answers. Claim C44's row rerun.

**Consequence.** Card GV21's patch is made again, with these.
