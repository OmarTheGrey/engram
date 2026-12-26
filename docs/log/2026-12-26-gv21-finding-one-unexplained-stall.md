---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV21
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/server/test/noninterference.test.ts
  - docs/log/2026-12-26-gv21-failure-suites-under-load-round-1.md
supersedes: none
---

**What.** In one full run of the server's tests a single statement on embedded Postgres got no answer for 35 seconds, and `noninterference.test.ts` failed with `DbTimeoutError`. The cause is not known.

**Why.** Either the machine stalled or the pipelined driver can hang, which would be this card's defect, so it was looked for.

**Result.** Not reproduced: 14,822 transactions of mixed batches on four handles, none over two seconds; 416 rounds of a schema made, a plane run and dropped, none over three; and the whole file alone, 50 passed, a watcher finding no session of its server in one state for four seconds in 843 looks. In that hour a harness test on SQLite alone ran 532 seconds against a limit of 300, which points to the machine.

**Consequence.** Card GV48 watches for it on a real server; in production the handle now connects again after such a stall.
