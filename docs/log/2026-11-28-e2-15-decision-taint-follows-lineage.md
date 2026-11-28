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

**What.** Rule (a)'s taint follows lineage: an item whose lineage, in any version and followed transitively, names an item that ever held model, compaction or external content counts as held-untrusted, in the plane (`heldUntrusted`) and in the oracle's replay (dogfood.ts), each written from the rule.

**Why.** The orchestrator's decision on review finding 2: a supersession successor built on the agent's item is a version of it, and before this it launders the agent's words like a re-save.

**Result.** A successor naming the agent's item takes no grant on its first write or after; a promotion's new version of a once-held item takes none (both new tests; removing the lineage walk fails 2 of 14). A rewrite changing the class of an item carrying grants counts like an added grant (review finding 4).

**Consequence.** The refusal is permanent for that id and anything naming it, with no override. Stated limit: a copy of the same words under a new id with no lineage starts clean, since the plane cannot tell a person's re-typing from an agent's.
