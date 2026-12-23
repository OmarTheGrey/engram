---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV40
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/projection-seam.ts
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/indexed-projection.test.ts
supersedes: none
---

**What.** Card GV3's oracle registers a one-item read (`ProjectionReads.one`) whose `live` is every item the reader reaches, not the one asked for; `Plane.readById` keeps only its id later (`i.id === only`). The indexed `reachOne` gives one item at most.

**Why.** Found when `reachSome`, the guard's reach over proposed ids, composed the oracle's read once per id: each call brought the whole reach, so the oracle world returned every reached item three times and the oracle test failed.

**Result.** `reachSome` keeps each call's own id under the oracle, and the read path keeps only proposed ids on both paths. The oracle test now also runs a guard over every named id after each step.

**Consequence.** The seam's comment now says the oracle's read gives more and a caller keeps its id.
