---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/app.ts
  - packages/server/src/admission.ts
  - packages/core/src/plane/queue.ts
supersedes: none
---

**What.** On SQLite most of a guard runs synchronously once its handler starts, so a counter of guards inside the handler rarely passes one: the backlog of an overloaded server waits in the event loop, between a request's arrival and its body being read, where a handler-level queue never sees it. The admission queue is therefore entered in a middleware after the credential check and before the body is read (each request yields there), and the wait bound covers the rest.

**Why.** Card GV22 asks for a bounded queue of guards waiting for the log; the plane's own write queue (`plane/queue.ts`) is an unbounded promise chain and sees only what reached it.

**Result.** The queue test holds two guards on a gate and refuses the third at once; the wait test refuses a guard that waited past its bound, both counted on an injected clock.

**Consequence.** A later card that moves the plane off the main thread keeps the entry point.
