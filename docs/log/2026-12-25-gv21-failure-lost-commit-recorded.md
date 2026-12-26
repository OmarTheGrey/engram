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
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/promote.ts
  - packages/core/test/db/lost-commit.test.ts
  - packages/server/test/log-lost.test.ts
supersedes: none
---

**What.** A connection lost while a write's `COMMIT` was in flight left a false record. With the server up, the log held the write's allow and then a deny, `engram/write/store-failure`, with the driver's words. With the server down, recording that deny failed, and its error, "nothing of this call was committed", replaced the one saying the outcome was not known.

**Why.** The write and the promotion treated every error as the store's. Before the card a loss closed the handle, so the false record could not be made.

**Result.** `recordedFailure` passes a lost connection or lease on untouched, and a record that fails never replaces what happened. The settle, handover, erasure, sweep, purge and supersession paths follow it. Twelve tests cut the connection at the commit, applied or not, server up or down.

**Consequence.** A handler that records a failure first asks whose failure it is.
