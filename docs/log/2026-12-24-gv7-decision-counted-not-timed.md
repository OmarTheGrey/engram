---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/deadline-route.test.ts
  - packages/core/test/property/deadline.test.ts
supersedes: none
---

**What.** The route test proves "returns by the deadline" by counted work, not wall clock: with a second handle holding the lock, the wait handed to the backend equals the time left on the injected timer, the busy timeout is restored, nothing is recorded, and the statistics count late answers on the same timer. The card's timed check (20 ms plus 5 ms) and card GV2's cells at 5, 10 and 20 ms go to Backlog.

**Why.** The lead's words of 2026-12-21: "dont do any multihour test or runs and backlog them for now"; the orchestrating note asks for injected clocks.

**Result.** Four route tests pass.

**Consequence.** Backlog: the timed route check and GV2's deadline cells.
