---
date: 2026-12-01
author: claude-agent
type: decision
card: ERASE-RES
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - specs/README.md
supersedes: none
---

**What.** The sweep stays as it is: a later offboarding's sweep keeps a record under an erased id whose erasure found none; only adoption deletes it.

**Why.** The put-back and sweep took five review rounds and a Quint model; the leftover is closed by the adoption the person's next read runs, which the model already purges at. Recording a failed put-back delete instead of throwing was suggested by E1.7's finding; it changes the sweep's control flow and the model, for no byte adoption does not already reach.

**Result.** No change to `offboard.ts` beyond the report's text.

**Consequence.** A store never adopted again keeps the leftover until it is; the residue check adopts once.
