---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV57
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
  - packages/core/test/property/timing-parity.test.ts
  - packages/core/test/property/invariants.test.ts
supersedes: none
---

**What.** `make test-invariants` at f7e93ffb1, on a loaded machine, passed 119 tests and failed 2, both on time limits. Invariant 5 ran past its 240 seconds. After timing parity's guard test on Postgres, the cleanup that drops leftover schemas ran past its 60 seconds; no assertion was reported, so the property is read as having held.

**Why.** Why the drops were slow was not measured. A guess: files waiting to be synced on the shared server, as for databases.

**Result.** By name, both tests passed three times at 12c905c9c and three times at 9d95107c7, the merged code, alternating. A traced copy of the parity test, its assertions unchanged, showed no count that differed and no error in its six runs.

**Consequence.** The slow cleanup is an open point of the card. No limit was raised.
