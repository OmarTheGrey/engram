---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/simulate.ts
  - packages/core/src/plane/simulate.ts
  - packages/mcp/src/agent/tools.ts
  - packages/core/test/unit/plane/simulate.test.ts
supersedes: none
---

**What.** Core's workload gains a `guard` step (question, k, purpose, candidates, deadline_ms). It replays as `Plane.guard` without the deadline, its outcome a read's. Pi records it only when the guard decided, inside the call so the entry precedes its event; `memory_guard` records it too. The limits are written out in simulate.ts (guard.ts imports the plane, which imports simulate.ts) and a test holds them equal.

**Why.** "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me" (the lead, 2026-12-03). Recording a guard as a read would make a session's replay differ in its reason; recording nothing would lose its event. The card's paths widen to core's simulator.

**Result.** A pi session that guards replays with no difference; memory_simulate replays an agent's guards.

**Consequence.** A recorded cut is timing, which a replay does not reproduce.
