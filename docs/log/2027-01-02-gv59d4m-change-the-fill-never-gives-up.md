---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/timeline-fill.ts
  - packages/core/test/unit/plane/timeline-fill.test.ts
  - test/e2e/log-pages.e2e.test.ts
supersedes: none
---

**What.** The fill of an older log's totals, after a batch that fails, waits half a minute, then twice as long each time, up to an hour, and is never given up. Until it is done `POST /events`, asked for a page or counts, says `preparing`, and the console says so on the three pages.

**Why.** It gave up after five failures, so one full disk left a server slow until it was started again (the review's finding 7).

**Result.** A test moves a fake clock six hours over a fill that always fails, then ends the fault: it goes on and begins again with a short wait. A browser test reads the words on a real log of 20,050 events, and sees them go once the totals are made.

**Consequence.** Under `--noninterference` the field is left out, since it follows the length of the whole log.
