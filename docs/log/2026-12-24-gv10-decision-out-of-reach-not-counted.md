---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/clearance.ts
  - packages/core/src/plane/withheld.ts
  - packages/core/src/plane/who-can-read.ts
supersedes: none
---

**What.** An item above the reader's clearance is out of its reach, as a withheld item is (ADR 0069, decision 4): not a candidate, not counted in `filtered`, its id unknown to a by-id read, who-can-read, explain-absent and every act naming it by id (`unlessHeld`), which now takes the policy (pair R18). Its owner always reads it; an item whose stored category the policy no longer declares reaches its owner alone.

**Why.** Counting it would tell a reader that something above it exists. A clearance protects an item from other readers, as a withhold does, and the card's fail-closed rule names the owner as the one reader left.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** Surfaces reading through `withholdLookup` apply the clearance of a read declaring no purpose.
