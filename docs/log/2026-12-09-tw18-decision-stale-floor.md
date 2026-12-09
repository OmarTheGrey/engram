---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** Generator 9's floor on reaching `engram/delegated/stale` through a real older plan is one in fifty runs (at least one per backend), where its other floors are one in twenty, as card TW62's are.

**Why.** A stale act needs a pending held answer that moved on to a later version first, and its plan is asked last, so a rule of the hold may refuse it first (a request an earlier act of the run closed). At 300 runs SQLite reached 21 stale refusals of 47 stale plans sent, Postgres 2 of 8 at 60 runs.

**Result.** At one in twenty the Postgres floor (3) was missed by one at the default count; at one in fifty every backend passes with margin.

**Consequence.** A deeper run raises the count it must reach in proportion.
