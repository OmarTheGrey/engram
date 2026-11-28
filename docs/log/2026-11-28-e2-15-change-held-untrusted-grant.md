---
date: 2026-11-28
author: claude-agent
type: change
card: E2.15
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/grants.ts
  - packages/core/test/unit/plane/provenance-holds.test.ts
supersedes: none
---

**What.** Finding E14-F3 closed: Plane.write and Plane.changeGrants refuse adding or widening a grant on an item any allowed version of which, or of the item its first version was promoted from, held model, compaction or external content, under `engram/grant/held-untrusted`, one deny event with its reason.

**Why.** Card E2.15 (a). The oracle already counted such a grant as a violation (`grantChangeProblem`), so the twin dogfood report would have shown one after a member re-saved her agent's words and granted them.

**Result.** Three cases of the new test pass: a rewrite carrying the grant, a rewrite then a grant change, the agent's words saved again then a grant change; Sam reads nothing. Mutation check: making `heldUntrustedRefusal` return null fails 3 of 11 tests in the file.

**Consequence.** The stateful model judges E14-F3 strictly; its counter is asserted zero.
