---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/principal-snapshot.test.ts
  - packages/core/src/plane/principal.ts
  - packages/core/src/plane/guard.ts
supersedes: none
---

**What.** The review's smaller misses, each closed. The row bound had no test, only the count bound. The snapshot computed and froze `holders` and `granted` (an items by scopes loop per build) that nothing read. The property never generated consent declarations and withdrawals, adoption, or approvals, though the card lists them. The guard's timing comment did not say that a refused snapshot reruns the whole read, store search included.

**Why.** The first build tested what it built, not every bound it stated, and leant on `gate` being classed wholesale.

**Result.** `setPrincipalBounds` and a row-bound test; the two fields dropped; the property's policy now reviews the role scope under an approval route to HR, and it approves, refuses, expires, declares, withdraws and adopts (seen counts above zero, both backends); the comment says it.

**Consequence.** The property covers every event kind the card names.
