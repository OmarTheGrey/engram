---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0080-a-page-of-the-log-is-read-by-its-lanes.md
  - packages/core/src/plane/timeline-table.ts
  - packages/core/test/property/timeline-tables.test.ts
supersedes: none
---

**What.** ADR 0080 is accepted: a page of the events, and their counts, are read by lanes and totals kept beside the log (migration 25).

**Why.** The orchestrating session accepted it on 2026-12-29 on condition: nobody waits for the tables, every answer before they are whole is made from the events, and a refused write's own share stays about a tenth of a millisecond.

**Result.** It accepted it as built on 2027-01-02, after reading the core, server, CLI and MCP changes: a batch held to its time, one that commits without a sync of its own, and a fill never given up. It asked for one guard, that only a log with a write-ahead log is filled so, which was made before the merge (#422).

**Consequence.** The tables are never evidence. What they say is held to the whole log by a property test on both backends.
