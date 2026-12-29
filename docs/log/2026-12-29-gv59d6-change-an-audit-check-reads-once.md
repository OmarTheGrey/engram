---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/test/unit/audit/report-work.test.ts
  - "make speed ENTRY=\"cli/audit verify\""
supersedes: none
---

**What.** `engram audit verify` counts a report's events from the walk that verifies the chain, as slice GV59d4 made the export do.

**Why.** It verified the whole chain and then read, opened and checked every event again for its counts.

**Result.** Each event's body is read once, held by a count at two sizes with a viewer, with an actor declared and with events since the report. On the baseline's log the check takes 2.9 seconds where the baseline's code takes 7.5, and the export 2.3 where it takes 7.3, run in turn; the export's part is mostly GV59d4's. The events before a chain began, which no entry holds, are still read by themselves.

**Consequence.** The seq a report states is compared with the chain before its counts are used, so a forged one fails where it did.
