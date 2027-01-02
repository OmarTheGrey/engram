---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0080-a-page-of-the-log-is-read-by-its-lanes.md
  - packages/core/test/property/timeline-tables.test.ts
supersedes: none
---

**What.** The id of the last event they hold is kept on the head row, and an append moves it on in its own transaction, only when they held the event before it.

**Why.** A process of an older Engram that has held the log open since before the migration goes on appending and knows none of this. Its events would be missing from pages and counts.

**Result.** Its events leave the mark behind. An answer compares the mark with the log's last event first: when they differ it is made from the events alone, and the asking catches up. An id and not a place: a log that lost its last events has others in their places, and the tables are then filled again. A test runs an older process's own statements beside a new one's, in turns.

**Consequence.** No answer lacks an event, on either backend.
