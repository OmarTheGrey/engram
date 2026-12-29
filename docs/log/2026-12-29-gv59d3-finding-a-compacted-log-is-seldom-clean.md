---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** A receipt over a compacted SQLite log is valid only while the log is very small. With some 36 adopted files it is already unchecked, before card GV59d3 and after.

**Why.** Compacting leaves a few stray bytes in every table larger than one page, whatever the table. The check rightly vouches for no byte it cannot explain.

**Result.** Tried on bare files: an ordinary table of 300 rows, one of 3,000 and one with an integer key each left one or two such pages. A table with one long row left none.

**Consequence.** An operator of a real log will read unchecked after a reclaim, though nothing erased is there. Telling a compaction's own remains from old ones, as the check does for the schema's page, needs a card of its own. Under shredding the check does not rest on this.
