---
date: 2026-11-28
author: claude-agent
type: decision
card: E2.15
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/plane/provenance-holds.test.ts
supersedes: none
---

**What.** Rule (a)'s taint follows lineage: an item whose lineage, in any version and transitively, names an item that ever held untrusted content counts as held-untrusted, in the plane (`heldUntrusted`) and the oracle's replay (dogfood.ts).

**Why.** The orchestrator's decision on review finding 2: a supersession successor built on the agent's item otherwise launders its words like a re-save.

**Result.** A successor naming the agent's item takes no grant, on its first write or after; nor does a promotion's new version of a once-held item. Removing the lineage walk fails 2 of 14 tests. A class change of an item carrying grants counts as an added grant (finding 4).

**Consequence.** The refusal is permanent for the id and anything naming it, with no override. Stated limit: a copy under a new id with no lineage starts clean; the plane cannot tell re-typing from an agent's words.
