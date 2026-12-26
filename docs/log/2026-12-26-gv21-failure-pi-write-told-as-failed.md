---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/pi-extension/src/extension.ts
  - packages/pi-extension/test/log-lost.test.ts
  - packages/core/src/db/unavailable.ts
supersedes: none
---

**What.** The third review ran real pi sessions and lost the database around `memory_write`'s commit. The memory was stored each time, and the model read `postgres: could not reach Postgres again: connect ECONNREFUSED 10.0.0.5:5432`. A write made again left two active items.

**Why.** The extension reads the log after each call to mirror its events, in a `finally`; its own error replaced the one that said the commit was in doubt. The retention sweep after a stored write threw as if the write had. Errors reached the model in the driver's words.

**Result.** The mirror never replaces an answer or an error, and mirrors what it missed with the next call. A stored write says so, with its id. Doubt is told in core's words, with the look to take. Six tests failed before.

**Consequence.** The pi surface had no test of a lost connection.
