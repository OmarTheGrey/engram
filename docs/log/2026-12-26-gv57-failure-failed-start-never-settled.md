---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV57
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/embedded-postgres.ts
  - packages/core/test/db/own-server.test.ts
supersedes: none
---

**What.** When the embedded server exited as it started, `startEmbeddedPostgres` never settled. Found by the card's review; in the helper since card E1.1.

**Why.** The library rejects a start once the server has exited. The helper then awaited the library's `stop()`, which waits for the exit event, already past.

**Result.** On a held port the start gave no answer in 90 seconds. A test block would have failed on its hook's limit with no reason, and the folder would have stayed. It now rejects with Postgres's own words and the folder's name, and deletes the folder. The first test of this card had used a fake start, which could not show it.

**Consequence.** `packages/bench/src/residue/backend.ts` starts its server by the same pattern and is not changed here.
