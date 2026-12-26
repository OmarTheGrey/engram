---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/store-change.ts
  - packages/core/src/db/lease.ts
  - packages/core/test/db/single-writer.test.ts
  - packages/core/test/unit/plane/store-change.test.ts
supersedes: none
---

**What.** A server whose lease another had taken still changed the store. Its write put its words there, and only then was the commit refused.

**Why.** The fence was asked by the log's transactions alone, and the store is written before the first of them.

**Result.** Every change core makes to a store goes through `plane/store-change.ts`, which asks `Db.fence()` first; a test refuses a store change made anywhere else in core. After a takeover, on both backends, the old server's write, promotion and grant change leave the store as it was, and an offboarding deposed half way deletes nothing more.

**Consequence.** One window remains, stated in `docs/postgres.md`: a server deposed between the fence and the store's own change makes that one change, and its commit is refused.
