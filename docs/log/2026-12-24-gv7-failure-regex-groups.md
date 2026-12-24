---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read-reason.ts
  - packages/core/test/property/read-reason.test.ts
supersedes: none
---

**What.** The first version of the reason's parser read the deadline clause and the cap clause from the wrong capture groups: the new group was counted after the cap's instead of before it, so every guard's reason failed to parse.

**Why.** A positional regular expression; the new clause sits between the fetch clause and the cap clause.

**Result.** The read-reason property failed on seven tests; renumbered (deadline 20 and 21, cap 22 and 23), all pass.

**Consequence.** None beyond the fix.
