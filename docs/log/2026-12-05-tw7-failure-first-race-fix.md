---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW7
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
supersedes: none
---

**What.** The first fix of the two-handle race, the slot checked again at commit, still failed its own test on both backends.

**Why.** The ends were not: an end refused as stale when its item's version had moved, so a fact another handle had closed later was never moved earlier; and a forced close of a guess could set a later `valid_to` than one already set, which the gate records as a reopening.

**Result.** Each end is now re-planned on the item as it stands, whatever its version: closed when it is still open past the new fact's start, skipped with no event when it already ended before it, refused as stale only when it is no longer active. Then 150 runs passed on SQLite and on embedded Postgres, and the property's two-handle case 600.

**Consequence.** None further.
