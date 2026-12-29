---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/probe.mjs
  - packages/perf/src/run/bench.ts
supersedes: none
---

**What.** Not every figure the card asks for can be had on every surface.

**Why.** node:sqlite gives no count of the rows a statement reads, only those it returns. Postgres counts them, and adds a session's to its total when the session ends, so a running server's cannot be told apart. Chromium's processes serve every page. A call in a process sends nothing. No meter is built for a system other than Windows.

**Result.** Each record says which figure is missing and why, in place of an estimate. For SQLite the statements whose plan walks a table or an index from its start are counted instead, asked of its planner. For Postgres the rows visited are given for commands alone.

**Consequence.** Part f's budgets can hold files loaded, statements, rows returned, scans, round trips and processes. Rows visited on SQLite need another library.
