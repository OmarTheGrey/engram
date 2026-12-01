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
  - packages/core/test/property/ceiling.test.ts
supersedes: docs/log/2026-12-01-e2-20-decision-ceiling-by-decider.md
---

**What.** A candidate is within a ceiling when the plane could decide no request (ten deciders, diff.ts's header) more openly under it. "More open" has two readings (verification N3):
- A sweep is compared item by item: keeping one item the ceiling retires is more open.
- A write is compared by its own outcome, and its landing's evictions only when both policies land it alike. Read item by item, every write-gate narrowing beside a budget would be a widening.

A promotion is open only when applied.

**Why.** Missing a widening is not acceptable, flagging an equivalent rewrite is.

**Result.** The property has 41 dimensions over ten deciders, each exercised. Its soundness claim is scoped to what it draws (N5).

**Consequence.** A new option needs a dimension and, where needed, a decider.
