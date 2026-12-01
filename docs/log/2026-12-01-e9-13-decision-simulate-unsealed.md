---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/simulate.ts
supersedes: none
---

**What.** `Plane.simulate` under a shred candidate runs its scratch log unsealed.

**Why.** No workload step offboards, so sealing changes no decision there.

**Result.** Tested: simulate takes a shred candidate and reports no change.

**Consequence.** If workloads gain offboarding, the scratch log needs a provider.
