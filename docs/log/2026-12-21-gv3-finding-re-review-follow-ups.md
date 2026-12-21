---
date: 2026-12-21
author: claude-orchestrator
type: finding
card: GV3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/log/projection-verify.ts
  - packages/core/test/helpers/projection.ts
supersedes: none
---

**What.** The focused re-review of the fix pass found nothing blocking and five points left for a later card.

**Why.** (1) The logged residual can move outcomes, not access: an item redacted and adopted again with identical content mid-search is matched by terms, so a store-only hit can drop or reorder. (2) The plan test covers the scenario's statements only, not withheld, narrowed, twin-ask, eviction, sweep or over-budget paths. (3) No test commits from a second connection mid-read. (4) `verifyProjection` takes no lock, so an append can fail it falsely, and it copies event bodies to OS temp, left on a crash. (5) `refillDigests` rereads every null row a handle cannot open. The differential runs on the twin profile in redact mode only.

**Result.** Recorded; the card merges on the lead's word.

**Consequence.** A later Govern card covers these. (Its evidence path for items.ts was corrected after the merge.)
