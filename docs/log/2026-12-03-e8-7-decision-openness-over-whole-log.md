---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/test/unit/plane/findings.test.ts
supersedes: none
---

**What.** A viewer sees the open findings whose lint event it may see, but whether one is open is judged over the whole log, not only over the events the viewer sees.

**Why.** A move is a write whose event names only its target scope, so a member of the old scope would keep the moved item's finding open forever.

**Result.** The answering event is never shown, only the finding's absence, which tells the member that the item changed or left; its own read of the scope already shows that. Cost if wrong: a member learns of a change to an item it read, a disclosure no larger than a read.

**Consequence.** ADR 0055, decision 3; a backlog row asks whether a moving write should name its source scope.
