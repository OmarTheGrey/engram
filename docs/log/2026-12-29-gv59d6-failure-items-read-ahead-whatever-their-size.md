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

**Why.** The bound on characters was looked at after the read, not before. The tests' wide items were only ever written, never named again.

**Result.** Found by the card's review: 120 items of half a million characters, then retired, ended a heap of 48 MB that the replay before fitted in, and 500 of 10,000 took 2.6 s in place of 0.2. Sizes are now asked first and at most half of what may be held is read ahead. Both logs replay as fast as before the card, in the same heap. The review also found a hand edited event whose item id is a number refused, where the replay before took it: it now takes the append's path.

**Consequence.** Tests count the characters read against once an event, at two widths, on both backends.
