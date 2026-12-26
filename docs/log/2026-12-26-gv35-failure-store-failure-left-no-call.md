---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/pi-extension/src/extension.ts
  - packages/pi-extension/test/plane.test.ts
supersedes: none
---

**What.** When the store failed under pi's guard (a guard without the text index), the session kept no trace that memory had been asked for. An unguarded read leaves its `engram.call` entry.

**Why.** The guard's step was recorded only after `Plane.guard` returned, so that a guard cut at the lock, which decides nothing, leaves none.

**Result.** A guard that threw now leaves its step; the test failed first. A call the plane refuses as malformed (a cap out of range) still leaves none, since replaying it would fail every later `memory_simulate`.

**Consequence.** A replay of such a session decides the guard on a working store, so it reports one event the session did not record, as it does for a failed read: the difference is the failure.
