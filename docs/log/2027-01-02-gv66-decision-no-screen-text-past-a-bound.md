---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV66
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/injection-screen.ts
  - packages/core/test/unit/policy/injection-screen.test.ts
supersedes: none
---

**What.** The injection screen makes no text of a record past 16 times the 100,000 characters a rule reads, and holds the write instead.

**Why.** A record's keys are written again before each value within them, so 72 kB of record made 160 million characters before any bound was asked. The bound is on the text made, not on the content sent: a string as long as a whole request is still read as it was.

**Result.** A rule that reads the text as written already holds anything past 100,000 characters, so every such write was held before and is held now. The failure names `content-text` and a RangeError where it named a rule and a length.

**Consequence.** It fails closed, in the words of a text that cannot be read. No bundled policy turns the screen on.
