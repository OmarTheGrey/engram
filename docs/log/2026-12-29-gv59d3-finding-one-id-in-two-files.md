---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/store-marks.ts
  - packages/core/test/unit/plane/store-marks.test.ts
supersedes: none
---

**What.** When one id lay in two files and one of them changed, a read counted fewer changes than a full listing did.

**Why.** What is adopted from one file changes what the other is judged against. The first listing judged both in one pass. The new pass read only the file that had changed and met the other one read later.

**Result.** A pass now reads every file that holds an id it reads. Reports and events over five passes, with a copy edited and then removed, equal those of a store listed whole.

**Consequence.** Files are not independent of each other: an id joins them.
