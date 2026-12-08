---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/ui/src/data.ts
  - packages/cli/src/tui/screens/twin.ts
supersedes: none
---

**What.** A retire from the screen drops the lineage ids its owner may not see. The item is read by its id first, and that read narrows lineage to the ids the reader is shown (`disclosedItem` in `visible.ts`); the retired version is written from what came back, so an ancestor in a scope the owner cannot read leaves the stored lineage.

**Why.** No route retires an item by its id; a surface can only write a whole next version, and it writes what it was shown.

**Result.** Found by the review's probe, kept as a limit: the retired item is never read again, but its record of ancestry is poorer.

**Consequence.** A retire-by-id route, which writes the stored item's next version in core, would keep it whole; no card asks for it yet.
