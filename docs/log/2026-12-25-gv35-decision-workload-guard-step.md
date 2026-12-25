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
  - packages/mcp/test/purpose.test.ts
supersedes: none
---

**What.** Core's workload gains a `guard` step (question, k, purpose, candidates, deadline_ms, retrieval). It replays as `Plane.guard` without the deadline, its outcome a read's; pi and `memory_guard` record one when the guard decided. A purpose the replayed policy does not list denies the step in the plane's words, nothing returned, under `engram/read/clearance`, the rule `engram policy test` gives that refusal. A read step carries its purpose too.

**Why.** "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me" (the lead, 2026-12-03). A guard recorded as a read would replay with another reason. No preset lists a purpose, so throwing failed every report; dropping the purpose would replay another clearance.

**Result.** A guarding pi session replays with no difference.

**Consequence.** A guard for a purpose shows as changed under every preset. A cut is timing, which no replay reproduces.
