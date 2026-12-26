---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/src/agent/profile.ts
  - packages/mcp/test/audience.test.ts
  - packages/server/test/audience.test.ts
  - packages/cli/test/client.test.ts
supersedes: none
---

**What.** Stacked on card GV35, a `memory_guard` call that named an audience became a step of the session's workload without it, so `memory_simulate` replayed it for the asker alone and reported as returned what the audience had kept out.

**Why.** Card GV35 records a guard's arguments by name; card GV34 added one. Each was right alone, and no conflict marked the spot.

**Result.** Such a guard is no longer a step: the report counts it under `left_out`, with the reason. A test failed first. The other readers were checked and tested: a workload file naming an audience is refused over HTTP and by `engram simulate`; explain, the timeline and the export name no member and no item kept out; the why-not says it answers for the asker alone.

**Consequence.** Card GV34b takes the replay, and the kit, the middleware and pi's recall, whose guard option names no audience.
