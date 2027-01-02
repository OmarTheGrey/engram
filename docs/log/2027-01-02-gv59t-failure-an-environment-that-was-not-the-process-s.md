---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - scripts/test/fresh.ts
  - fixtures/ci/temp-guard/state-1.fixture.ts
  - packages/adapters/test/letta/letta.test.ts
  - scripts/test/temp.ts
supersedes: none
---

**What.** Two test files failed in whole runs with SQLite's "unable to open database file", and passed alone.

**Why.** `letta.test.ts` ended by putting a plain object in `process.env`'s place. In a worker that goes on to other files, every later change then reached that object and not the process, whose temporary folder was one already removed; SQLite makes its statement journal there.

**Result.** The test puts its variables back by name, and the setup of every file puts the process's own environment back. The guard's fixture now does the same harm, and fails without the repair. A second fault of the same kind: Mem0 closes its database only when its handle is collected, so a refused removal asks for a collection first.

**Consequence.** A failure that depends on which file ran before is looked for in what the worker kept.
