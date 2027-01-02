---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/events.ts
  - packages/server/test/events-page.test.ts
  - packages/server/test/approval-fill.test.ts
supersedes: none
---

**What.** After the rebase, the first event of a log migrated only as far as migration 23 failed on a table it does not have, and a test of the fill had planted events whose bodies named another place than their rows.

**Why.** The head row of such a log says nothing of the timeline, which was read as a log that begins with it. The test's events were as an edited log's, which the fix of the review's finding 3 leaves alone.

**Result.** A log with no head row is asked once whether it holds the tables, as card GV59d2's are. The test's events now say what their rows do.

**Consequence.** The server's suites run on each branch before a review, not after it: this test had not run since the fix.
