---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/projection-rows.ts
  - packages/core/test/unit/replay-work.test.ts
  - packages/core/test/unit/log/cut-heap.test.ts
supersedes: none
---

**What.** A replay read every item a page of events names at once, up to 500, whatever their size, and once they passed what it may hold wrote and read the rest again at each event.

**Why.** The bound was looked at after the read. The tests' wide items were never named again.

**Result.** Found by the card's review: 120 items of half a million characters, retired, ended a 48 MB heap the replay before fitted in, and 500 of 10,000 took 2.6 s for 0.2. Sizes are now asked first and at most half of what may be held is read ahead; both logs replay about as fast as before. A hand edited event whose item id is a number was refused, where the replay before took it: it takes the append's path.

**Consequence.** Tests count the characters read against once an event, at two widths, on both backends.
