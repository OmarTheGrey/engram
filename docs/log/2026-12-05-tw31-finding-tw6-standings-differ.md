---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW31
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - docs/bundle.md
supersedes: none
---

**What.** Reading card TW6's branch (`standingOf` and `originOf`, read only) for consistency, two places where its standings and these classes disagree on the same provenance.

**Why.** The orchestrating session asked that the names and mapping agree, or that the difference be stated.

**Result.** TW6's `originOf` counts content as the owner's only when the first event's actor equals `item.owner`, so the person's own import, written by `import:<person>`, reads `external` until accepted; here it is `provided`. TW6 counts a promotion that made an id as made by whoever promoted it, so a reviewer's promotion of the person's statement into a team reads `external` there; here it keeps its source's maker. TW31's `contentMakers` could serve both.

**Consequence.** For card TW6's review: share one maker function once both are merged.
