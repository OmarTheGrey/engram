---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The third review found kept entries that were not text kept whole: a held-id write's `item` and `event.item`, its decision, rule and evictions. A log size planted in the item's confidence or a new key passed as declared.

**Why.** Only free text needed a pattern; a kept object or number had no stated bound.

**Result.** Each kept field that is not text carries a constraint the kit checks on both sides of a pair: the request's own item as the plane records it, a decision or rule from a fixed list, an eviction's every field. A structural test refuses a kept entry with neither pattern nor constraint. The review's plant and two more (an object, a number, a key) failed to be caught before and are caught after.

**Consequence.** A field the plane begins to set on a write fails the property until its constraint names it.
