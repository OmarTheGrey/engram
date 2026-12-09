---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW42
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/view/src/procedures.ts
  - packages/ui/src/Procedures.tsx
  - packages/mcp/test/agent-fixes.test.ts
supersedes: none
---

**What.** `memory_procedure_check` (POST /procedures/check) answered k of n and the gate's decision as a nested object, so an agent or a person reading the counts saw a passing replay and not that admission would be refused for person content.

**Why.** The review asked how an agent would learn of the hold before admitting.

**Result.** The check gains `admission`: `admitted`, `held_for` (the rule refusing an admission the record alone meets, such as `engram/promote/person-content`) and a `line` saying both. The route's contract, the SDK, the inspector's procedure page (`replay-admission`, through `@engram/view`'s `admissionText`) and the MCP tool's description carry it; the skill's example saves it.

**Consequence.** The hold is seen before anything is presented for admission.
