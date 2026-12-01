---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/unit/policy/cases.test.ts
supersedes: docs/log/2026-12-01-e2-20-decision-floor-relabels.md
---

**What.** Turning `trust.unattested_floor` on where the ceiling has it off is a widening in three cases:
- The candidate admits `external` at a level where the ceiling refuses another kind a caller could claim.
- The ceiling has an opt-out naming a source other than external, and the candidate's person rule admits external.
- The candidate has protect_trusted on, whatever its budgets.

Turning it off where the ceiling has it on is always one.

**Why.** The floor relabels, it does not filter. The recorded kind decides what the write rule admits and which opt-outs cover the write. Under protect_trusted it decides what is shielded: an item recorded at external is shielded from no source, where the ceiling shields the claimed kind (verification N1), and which victims an eviction may take.

**Result.** Each has a unit case; the property's `rewrite` decider draws the shield.

**Consequence.** Medium-trust is flagged on it against medium.
