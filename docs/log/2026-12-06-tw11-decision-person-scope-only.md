---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/withhold.ts
  - packages/core/test/unit/plane/withhold.test.ts
supersedes: none
---

**What.** A withhold covers only items of the person's own person scope that the person owns; a withhold naming the person's item in a team or role scope is refused as an unknown item.

**Why.** The card speaks of what a twin keeps back. A person's items in a shared scope are organisational memory its members read by membership; letting their author hide them from the scope would be a power over shared memory no card asked for.

**Result.** `evaluateSet` checks the item's scope and owner; the acceptance test refuses Dana's withhold of her team item under `engram/withhold/unknown`.

**Consequence.** A pause holds back the person scope only; shared items stay as the scope's policy reads them.
