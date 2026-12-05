---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW9
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/pi-package/src/interview.ts
  - packages/pi-extension/src/replay.ts
  - packages/core/src/simulate.ts
supersedes: none
---

**What.** `/engram-interview` mirrors every event into the pi session as `engram.event`, but records no `engram.call`.

**Why.** Card PX2's replay needs each call as a workload step; a read step has no `within` (the profile read is narrowed), and the answer's item is built in core.

**Result.** A session in which the person ran the interview rebuilds the log from its events, but replaying its calls through the plane reports the interview's events as not reproduced.

**Consequence.** A backlog row: `within` on core's read step, and the interview's calls recorded beside its events.
