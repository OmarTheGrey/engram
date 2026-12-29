---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/lint.ts
supersedes: none
---

**What.** The rows a lint reads still move with items of the linted scope that are withheld from the person who lints it.

**Why.** The card asks that what an asker may not be told of adds no work anyone else can count.

**Result.** It is as before this slice, and less: a lint read every item of every scope, hidden or not, and now reads its own scope's and the items those name. A lint must judge an item to know whether it may name it, and its answer says nothing of the ones it may not.

**Consequence.** Left as it is, and stated. A member of another person's scope could learn from a lint's time, not its answer, that the scope holds more than it is shown.
