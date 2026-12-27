---
date: 2026-12-27
author: claude-orchestrator
type: finding
card: GV54
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/snapshot.test.ts
  - packages/core/test/property/delegation.test.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The core property suites, the timing-parity route and noninterference were run at up to ten times or more their usual depth on round 6's head, on SQLite and, but for noninterference, embedded Postgres.

**Why.** The lead gave machine time for long runs on 2026-12-27.

**Result.** Of 221 tests, 218 passed. No leak was found: noninterference held at 60 runs against 12. One failure is the finding on held writes. One was the snapshot test expecting a restore of a log sealed while empty, which has nothing to restore. One was a count of denied facet grants at 9 where 10 were asked for.

**Consequence.** The two tests are corrected and pass at the same depth. No product code changed but a comment.
