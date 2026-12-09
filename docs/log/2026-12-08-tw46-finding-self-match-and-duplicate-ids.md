---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW46
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/test/unit/twin/temporal.test.ts
supersedes: none
---

**What.** `proposeNearDuplicates` had no way to leave out the item being checked, and `buildNameIndex` indexed an id given twice twice.

**Why.** A caller checking an item against an index that holds it would get the item proposed as its own duplicate; a repeated id gave two exact proposals with the same id and a bucket list with repeats.

**Result.** An optional `self_id` is never proposed, exactly or fuzzily, from a list or an index; an id is indexed once, under its first name in the order given. Two tests cover both; each failed first.

**Consequence.** Cards TW25 and TW26 should pass `self_id` when they check an item against its own store.
