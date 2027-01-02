---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/EventTable.tsx
  - test/e2e/log-pages.e2e.test.ts
supersedes: none
---

**What.** With a chip of whose act chosen, the log page counted every event as of that kind until the rest of them had loaded.

**Why.** The server's counts do not say whose act an event was, and the page used them all the same.

**Result.** It says it is loading the rest to count them, and then the number the chip shows. A browser test holds the answer back and reads both.

**Consequence.** No count on the page is of something other than what it names (the review's finding 8).
