---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0080-a-page-of-the-log-is-read-by-its-lanes.md
  - packages/core/src/plane/timeline.ts
  - packages/core/test/property/timeline-tables.test.ts
supersedes: none
---

**What.** `POST /events`, whose act each event was, the governance history and the withheld counts' guards are read by small tables written with the events (migration 25). The console and `memory_events` ask for a page, a filter and counts.

**Why.** Each read the whole log to show fifty rows or eight figures.

**Result.** Every page and every count equals what the whole log says, over generated logs with rollups, rebuilds, an older writer, clearance, withholds and an erasure, for every actor, on SQLite and Postgres. Statements and rows are the same whether something is hidden or was never there.

**Consequence.** The tables are derived. Verification, the audit report and receipts never read them. An answer without a limit is byte for byte what it was.
