---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/policy/cases.ts
supersedes: docs/log/2026-12-01-e2-20-decision-level.md
---

**What.** A write case is judged by plane/write.ts `judgeWrite`, the pure part of the plane's write decision, extracted from decideWrite. It sets the provenance, runs evaluateWrite and makes the import cap's second judgement, with an empty retired-content map and no projected log. A read case is judged by evaluateRead. The superseded entry named withPlaneProvenance then evaluateWrite, a copy that missed the second judgement (review E2.20-5).

**Why.** The orchestrator's decision: call the function the plane calls, not a copy. What needs the log (planeRefusal, the held-untrusted rule, the budget refusal, retired content, lineage) stays outside a case, as before. With no history none of it refuses, which the property against Plane.checkWrite confirms.

**Result.** One function, three callers: decideWrite, runCase and the ceiling property's write and landing deciders.

**Consequence.** If the plane adds a pure write step, it belongs in judgeWrite.
