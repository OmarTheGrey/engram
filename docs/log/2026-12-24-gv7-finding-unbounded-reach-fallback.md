---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/db.ts
  - packages/core/src/plane/principal.ts
  - packages/core/src/items.ts
  - packages/core/test/property/deadline.test.ts
supersedes: none
---

**What.** The review's second finding. When writes move the head between the two looks at reach before the lock, card GV4's principal snapshot and card GV3's reach read it under the lock in an outermost transaction with no bound, before the read's own bounded one, so a 20 ms guard could wait five seconds on SQLite. The documentation said the deadline bounds the whole call.

**Why.** Card GV7 bounded the read's own lock and missed the fallbacks that ran before it.

**Result.** boundedTransaction in db.ts reads the time left only when a fallback is taken; resolvePrincipal and reachOf take it; prepareRead turns its DbLockWaitError into the lock's cut. A churning Db wrapper counted [unbounded, 20] first; now every outermost transaction of a deadline guard carries a bound, on both backends and both reach paths, and a refused fallback is the lock's cut.

**Consequence.** guard.ts and architecture.md state it.
