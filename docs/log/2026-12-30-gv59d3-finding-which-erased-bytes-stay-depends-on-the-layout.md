---
date: 2026-12-30
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - packages/cli/test/consent-erase.test.ts
  - packages/core/test/unit/log/sqlite-bytes.test.ts
  - docs/log/2026-12-05-tw40-measurement-erasure-residue.md
  - docs/log/2026-12-07-tw11-measurement-erasure-residue.md
  - docs/log/2026-12-08-tw34-measurement-erasure-residue.md
  - docs/log/2026-12-21-residue-rows-measurement-erasure-residue.md
  - docs/log/2026-12-25-gv10-measurement-erasure-residue.md
supersedes: none
---

**What.** Which erased bytes a SQLite log's files still hold under redaction moves when a table is added, as five earlier entries recorded.

**Why.** SQLite copies its write-ahead log into the main file after so many pages, and overwrites it. New tables add pages, so that comes at other moments.

**Result.** Run on each merge: migration 23 moved Letta, MCP memory and Mem0, migration 24 files and Mem0, whose main file rose by three. With the copying off, every store gave 160 of 160 on every merge. That is the ceiling, so it shows where the difference comes from and no more.

**Consequence.** These counts say that bytes stay, not how many will. `--reclaim` removes them: tested for opt-out words through the command and for a bare table, not yet for a memory's text.
