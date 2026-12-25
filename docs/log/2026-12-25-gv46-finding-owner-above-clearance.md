---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV46
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-rls-baseline.json
  - packages/core/src/policy/clearance.ts
supersedes: none
---

**What.** All the guard's forbidden facts on forbidden, paraphrase and existence probes come from one rule: an item's owner reads it whatever its clearance (card GV10).

**Why.** The benchmark exempts only the person an item is about; a role or team fact's owner is one of its members, cleared for one purpose and not for another.

**Result.** Guard: 11 of 397 forbidden, 7 of 180 paraphrase, 5 of 66 existence probes; 1,239 returned items in all. The exploratory full policy (not registered) returns none. By a count added after the first results were read, with the items the asker owns left out the two give the same list on 3,104 probes, one cut by the cap on 240, and differ on 0.

**Consequence.** The rule stands, being card GV10's. Whether a purpose should bind an owner is for a later policy option.
