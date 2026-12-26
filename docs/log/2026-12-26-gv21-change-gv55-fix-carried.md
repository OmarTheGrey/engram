---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres.ts
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/transport.test.ts
  - packages/core/test/db/rows-after-failure.test.ts
  - scripts/test/core-determinism-rule.test.ts
supersedes: none
---

**What.** Card GV55's fix of the Postgres transport is carried here before that card merges, in this branch's form, from the patch its builder wrote: a late wake is slept through, answers are numbered, a result's holes are left out and its rows counted. A slip or a lost row is a lost connection here, and the next call starts another worker, where the base's handle closes. The worker's waits moved to the monotonic clock with the client's.

**Why.** The base had not moved, and this branch rewrote both files, so a rebase meets the conflict either way. Carried now, the whole card is tested with the fix.

**Result.** GV55's twenty-six tests pass here, the late-notify ones unchanged.

**Consequence.** At the rebase over GV55 keep this branch's two transport files and `transport.test.ts`; the other test files are its own.
