---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/hold.ts
  - packages/core/src/index.ts
supersedes: none
---

**What.** The hold's acts and views are free functions over `PlaneDeps` exported from core (`markReviewFirst`, `clearReviewFirst`, `reviewMarks`, `heldAnswers`, `releaseHeldAnswer`, `editHeldAnswer`, `twinDeliveries`), not new Plane methods; the decline is `Plane.refuse`, which now handles held answers.

**Why.** Card TW17's `answerTwin` and card TW24's batch acts are free functions; the release and edit take the injected renderer as `answerTwin` does. No Plane method was added, so the invariants file's surface classification is unchanged.

**Result.** Every surface calls core through the route table.

**Consequence.** A later card may lift them onto Plane with the classification.
