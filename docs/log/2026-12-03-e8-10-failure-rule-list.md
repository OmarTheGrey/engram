---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/dogfood-report.test.ts
supersedes: none
---

**What.** The core project's run after the second verification's fix failed `every engram/ rule id core names is on the list` (card E9.5's review, E95-12): the new `engram/timeline/moved-out` was not on `ENGRAM_RULES`.

**Why.** The dogfood report's fixed list must name every `engram/` rule id core names, and the fix added one without it. The same run failed the secrets admission timing test, which passes alone (load, as before).

**Result.** `engram/timeline/moved-out` is on the list; both files pass, 309 tests.

**Consequence.** A new rule id in core goes on `ENGRAM_RULES` in the same change.
