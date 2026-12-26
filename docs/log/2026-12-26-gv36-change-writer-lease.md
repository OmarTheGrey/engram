---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/gateway.ts
  - packages/gateway/src/guard.ts
  - packages/gateway/src/app.ts
  - packages/gateway/test/log-lost.test.ts
  - packages/cli/test/gateway.test.ts
supersedes: none
---

**What.** On card GV21's head the gateway takes the log's writer lease at open, held as `engram gateway pid N`. A question its log cannot answer is 503 with the server's own code, `lease_lost` or `log_unavailable`, and `GET /health` says the same of a log the process will not serve again.

**Why.** Without it a gateway and an `engram serve` both opened one log, with nothing said: the test, before the change, saw the second start. A lost connection would have been told as a guard that failed, and health stayed ok.

**Result.** Six tests failed first and pass now: a second gateway and an `engram serve` refused with the holder's name, the next epoch after a stop, both codes in both modes, whole and streamed, and no model called.

**Consequence.** Card GV21's one-writer rule holds for every process that serves a log.
