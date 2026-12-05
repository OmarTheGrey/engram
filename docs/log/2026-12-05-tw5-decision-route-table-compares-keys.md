---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW5
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** The route-table test compares each content route's call made with a delegate key against the same call made with a model key, event by event, and requires new words at `model` or below; it does not require "nothing recorded above model".

**Why.** A close keeps the item's provenance (card E2.15, `keptOnClose`), so the agent's supersede close of Dana's own item records `user`, on main and rightly: the words are hers. The plain clause would fail on main.

**Result.** The comparison catches mutation M2. Two more choices: a colleague read is judged by the returned item's own words, not by its id or lineage (Dana's rewrite of the agent's item, and her successor to one, are her own words, which two runs flagged); TW61's property's mutant is named `CK` (content kind), since that property has no number.

**Consequence.** None.
