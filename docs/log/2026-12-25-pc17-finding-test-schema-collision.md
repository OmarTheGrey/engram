---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: PC17
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
  - packages/core/test/unit/events.test.ts
supersedes: none
---

**What.** In a whole run of the core project, every Postgres test of `events.test.ts` failed with a schema that already existed. This is not load.

**Why.** `freshSchema` names a schema from the process id, the pool slot and a counter starting at zero in each process. A run starts a process per test file on one server, and Windows gives a process id out again; a later file under the same id and slot asks for names an earlier file made and left behind.

**Result.** The file passes alone. The helper is every card's and not this one's, so it is left as it is.

**Consequence.** Any Postgres file can fail this way in a whole run and read as a flake. A name part no process id repeats, such as its start time, closes it, the teardown's pattern following. For a follow-up card.
