---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/projection-rows.ts
  - packages/core/src/events.ts
supersedes: none
---

**What.** A replay's speed comes from where its rows go, not from a second way of projecting an event.

**Why.** A rebuild written as set statements over the stored bodies, or as a bulk copy, would be a second projection rule, which could drift from the one an append runs, and would cast stored text to JSON in the database, which some stored text breaks.

**Result.** `project` and `projectItem` stay in events.ts and are given an object that reads and writes rows: at once for an append, held for a replay. An event no Engram writes, met in a log edited by hand, goes the append's way, so it fails where it failed.

**Consequence.** No ADR: nothing outside core sees it. Cards that add to the projection follow the note above `project`.
