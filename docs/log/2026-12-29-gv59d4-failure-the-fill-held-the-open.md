---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0080-a-page-of-the-log-is-read-by-its-lanes.md
  - packages/core/src/plane/timeline-table.ts
supersedes: none
---

**What.** The timeline's tables were filled at the first open after an upgrade: 78 to 108 s for one half on a million events, 34 to 53 s for the other.

**Why.** The estimate before building was 10 to 20 s. It left out the seek of each item's earlier scope and the write of each event's rows.

**Result.** A line on stderr said what was happening, which made the wait honest and no shorter. A hook or a server would have been held for two minutes.

**Consequence.** Filled behind the answers instead. Estimates of a pass over a log are taken from a run of it on a million events.
