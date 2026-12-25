---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/admission.ts
  - packages/server/test/admission.test.ts
  - research/configs/guard-load.json
supersedes: none
---

**What.** The limits, set before any soak: a queue of 64 guards held at once; 10 guards a second per actor with a burst of 20; a second's wait at most from entering the queue to the plane; 10 failed API keys a key id and 30 failed credentials an address a minute, each a token bucket. All proposed; `--guard-admission` changes the first three.

**Why.** The level is 20 guards a second across every asker (card GV2), so one actor may take half of it and burst past it; 64 held guards are about three seconds of arrivals at the level, and a guard older than a second has likely lost its asker. One address can make the server hash at most one wrong key every two seconds.

**Result.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Consequence.** The full soak (Backlog) measures them; a later card may tune them.
