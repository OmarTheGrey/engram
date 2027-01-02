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
  - packages/cli/src/log.ts
  - packages/core/test/unit/replay-work.test.ts
supersedes: none
---

**What.** A rebuild of the projection filled the timeline's tables too, which broke two promises of card GV59d6: its statements grow with its pages alone, and one that fails at any statement leaves what it found.

**Why.** The fill ran inside `rebuild` and its failures were passed over, since answers are right without it. Each part of it took four statements for a few dozen events.

**Result.** A rebuild empties the tables and no more. `engram log rebuild` fills them after it, in transactions of their own, and any other caller leaves them to whoever opens the log next. A batch nobody waits for goes over more events between two looks at the clock. Card GV59d6's tests pass as they were written.

**Consequence.** What a rebuild says it did is again all it did.
