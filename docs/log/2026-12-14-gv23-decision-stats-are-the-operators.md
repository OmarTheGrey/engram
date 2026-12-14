---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV23
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/guard-stats.ts
  - packages/server/test/guard-stats.test.ts
  - packages/cli/test/guard-stats.test.ts
supersedes: none
---

**What.** `POST /guard/stats` answers in process, under `--insecure-loopback`, and on a server with credentials only to the actors `engram serve --stats-reader` names (none by default). Anyone else gets one 403, the same bytes whatever the log holds. The card said any verified actor.

**Why.** Aggregate is not enough: guard counts move with other askers' activity, fetch and resolve times with how much others hold, released-nothing counts with others' failures. Card GV1's fix pass removed timings from asker answers for this leak. In process the caller holds the log file; the waiver already believes any local caller as any actor. The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Result.** A refused caller learns only that it is not a reader. A reader learns the server's whole guard load, never an actor, scope or item.

**Consequence.** GV31's declared list names every field but `buckets_ms` and `notes`.
