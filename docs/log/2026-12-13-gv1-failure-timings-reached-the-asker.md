---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/server/src/contract.ts
supersedes: none
---

**What.** The first build put the five stage timings in `POST /guard`'s answer, in `memory_guard`'s structured content and in `engram guard`'s output. The resolve mark comes after a full read of the projection and the fetch mark after a second one under the lock, so the times grew with items the asker may not read (the review measured resolve 0.14 to 7.2 ms and fetch 0.33 to 11.7 ms with 3,000 items hidden).

**Why.** The card asked for the timings in the response, and the build did not ask what they reveal; the existing route test compared shapes, not whole answers across two logs.

**Result.** Removed from every answer to an asker (finding 1); a whole-response two-log test now holds it.

**Consequence.** None beyond the fix.
