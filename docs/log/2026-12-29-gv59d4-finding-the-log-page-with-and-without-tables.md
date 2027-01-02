---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0080-a-page-of-the-log-is-read-by-its-lanes.md
  - docs/tasks/GV59.md
supersedes: none
---

**What.** The log page's first events and the withheld counts, with the migration and without, on SQLite.

**Why.** The lead's agent asked whether the step is worth its size.

**Result.** On 100,000 events: the events 752 ms and their acts 705 ms without; a page of 200 is 12 ms and the counts 76 ms with. On a million: 11.1 s and 11.0 s, in 8 GB, without; 20 ms and 102 ms with. The guards' reasons: 0.88 s and 5.7 s without, 0.2 ms with. A refused write costs 0.06 to 0.12 ms more; a guard nothing.

**Consequence.** Kept. One filter stays slow at a million events: another actor's in a busy scope, 1.3 s.
