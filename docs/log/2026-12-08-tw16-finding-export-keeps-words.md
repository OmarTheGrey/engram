---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/export.ts
  - docs/bundle.md
supersedes: none
---

**What.** The owner's export bundle carries every item of their scope, so it carries the asker's words in a question; a bundle made before the asker's offboarding keeps them after it, outside the plane's reach. Found by card TW16's review.

**Why.** A bundle is a file the person holds; the asker's erasure reaches the log and the store, not copies already made.

**Result.** Not fixed; the row's portability class is `external`, so `engram export --portable` leaves it out.

**Consequence.** Card TW29 or a bundle card may leave questions out of the subject's bundle.
