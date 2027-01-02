---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/diff.ts
  - docs/tasks/GV59.md
supersedes: none
---

**What.** Of the agent profile's tools, warm, at 10,000 items and 100,000 events, these took more than 100 ms on a loaded PC.

**Why.** The budget of a served tool is 100 ms.

**Result.** Warm, before and with GV59d4m's tables, which an open session fills in under a minute: events 974 ms and 11, the policy's history 195 and 1, the opt-outs 964 and 5, the withholds 964 and 4, the withheld counts 1,295 and 3, `twin_notices` 1,005 and 44. Left: `memory_diff` 0.8 to 1.0 s, which rebuilds the scope at both points from every event, and, frozen, `memory_procedures`, 0.9 s. A read over a store spends 130 ms on 10,000 files.

**Consequence.** `memory_diff` wants a slice of its own, since an item no event touched may still change by time alone.
