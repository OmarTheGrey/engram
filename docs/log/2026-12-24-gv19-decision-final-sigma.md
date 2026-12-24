---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/db/migrate.ts
supersedes: none
---

**What.** The tokeniser folds the final sigma into the medial one after lower-casing; migration 19's fill re-indexes, under the new tokeniser, every item in the clear whose content holds a sigma, keeping each row's number.

**Why.** Card GV52's row 40: JavaScript lower-cases a capital sigma by context, so "ΟΔΟΣ1" and "οδοσ1" were two words. Unicode case folding maps the final form to the medial one. Re-indexing only items holding a sigma leaves every other posting byte for byte.

**Result.** The unit test writes the old posting, sees the fetch miss, migrates, sees it hit; without the fold it fails (red check). The guard's index pipeline is an option no registered preset sets.

**Consequence.** Row 40 closed.
