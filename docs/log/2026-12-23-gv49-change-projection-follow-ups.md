---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV49
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/adopt.ts
  - packages/core/src/crypto/digest-key.ts
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/unit/plane/snapshot-retry.test.ts
  - packages/core/test/unit/plane/withheld-cost.test.ts
  - packages/core/test/unit/plane/digest-refill-once.test.ts
supersedes: none
---

**What.** Card GV3's re-review closed: the second look keeps a store hit on an item redacted and written again mid-search; GUARD_PATH covers withheld, narrowed, twin-ask, sweep, adoption and eviction paths, every statement a seek on both backends; a second connection commits between the snapshot's looks in a test; the projection check holds the log's lock and writes no file; the refill reads an unopenable row once; `CHANGES_ITEM` shared.

**Why.** The lead, 2026-12-23: make the whole product perfect.

**Result.** Pilot-run code edited: `items.ts`, `plane/read.ts`, `plane/adopt.ts`, `policy/withhold.ts`. Registered bytes: unmoved (the 14 replays, 0 new calls; gatemem 9f24b09c); `make test-invariants` passed.

**Consequence.** A read under a withhold reads far fewer bodies.
