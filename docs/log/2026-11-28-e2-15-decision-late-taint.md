---
date: 2026-11-28
author: claude-agent
type: decision
card: E2.15
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/dogfood-report.test.ts
  - packages/core/test/unit/plane/provenance-holds.test.ts
supersedes: none
---

**What.** The dogfood replay keeps its tainted set closed under descendants: when an item becomes tainted, every item already naming it in its lineage, through any number of hops, is tainted too, however late the taint arrives.

**Why.** Verification finding A: one hop was read live, so a model rewrite of A after B (naming A) and C (naming B) were written left a grant on C unjudged, though the plane refuses it. Finding B: no test failed without the lineage clause.

**Result.** Four dogfood-report cases (one hop, two hops, two hops with the taint late, a user-only control): removing the lineage clause fails 2, removing the descendant walk fails 1. A direct case for the class-change clause fails 1 of 16 without it. The injection screen's demoted close shares the review rule's tested branch; no case of its own.

**Consequence.** Plane and oracle read lineage taint alike.
