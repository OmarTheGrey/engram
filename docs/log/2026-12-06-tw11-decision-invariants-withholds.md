---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - packages/core/src/oracle.ts
supersedes: none
---

**What.** The lead-owned invariants file gains a test, invariant 1 with withholds, and classifies the five new Plane methods in its surface check; the oracle gains `keptBack`, its own reading of a withhold.

**Why.** Card TW11's step 4: a withheld item returned to another reader must be a violation. A test of its own, with its own seed and counters, leaves invariant 1's draws and the mutation audit's runs as they were.

**Result.** 300 runs: three people's items and grants, withholds of items and facets, pauses, releases and resumes, some with ends, reads before and after the ends; every returned item must be `readable` and not `keptBack` by the rows the run saw set, and the owner must read its own withheld item. A read filter with the check removed fails it. Needs a second reviewer, as the convention asks.

**Consequence.** No frozen mutant yet (a finding).
