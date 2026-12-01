---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/cases.ts
supersedes: none
---

**What.** A case runs at the decision level: a write case through the plane's provenance step (`withPlaneProvenance`, so the actor's source or the trust floor sets the kind judged) and then `evaluateWrite` with an empty retired-content map; a read case through `evaluateRead`, with an optional `valid_at`. No log, store or clock; an item that fails the schema is denied under engram/write/schema, as the plane denies it.

**Why.** The card's risk: overlap with `engram simulate`. Simulate replays a workload through a fresh plane; a case is one decision a policy author expects, so it stays at the two pure deciders the Plane calls.

**Result.** A case cannot test the retired-content rule, budgets and evictions, lineage, approval routes or promotion; the suites say so in the result's limits.

**Consequence.** If authors need those, a field for retired content is next, not a second simulator.
