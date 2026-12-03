---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.6
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/server/test/procedures.test.ts
supersedes: none
---

**What.** `POST /procedures/admit` keeps its `to` and calls core's `admitProcedure`, which refuses with 400 (`InvalidCallError`, no event) any `to` but the item's own scope for an item the actor can reach; an unknown or unreachable id goes to `Plane.promote`, which refuses it as any promotion.

**Why.** Review finding E9.6-1: the route let a caller widen a procedure. Dropping `to` would leave a hidden id's deny event no target scope to record; refusing the widening only where the actor reaches the item keeps a hidden id and a missing one alike (the leak suite's comparisons).

**Result.** A widening attempt appends nothing and lands nothing in the other scope (route test); a hidden id answers as a missing one (core test).

**Consequence.** No surface carries a replay for a widening.
