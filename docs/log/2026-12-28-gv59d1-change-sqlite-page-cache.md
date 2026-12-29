---
date: 2026-12-28
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/sqlite.ts
supersedes: none
---

**What.** Each SQLite connection to a file may hold 64 MiB of its pages, where SQLite's default is 2.

**Why.** A match's row lies anywhere in the items table, so on a one-gigabyte log each was read from the operating system again.

**Result.** On the registered workload at 100,000 items the fetch's mean fell from 7.0 to 4.4 ms and one guard's 99th percentile from 38 to 25. At 16 MiB the 99th percentile barely moved; 256 MiB gave 19. Memory is taken only as pages are read, and on a log one server holds the pages stay; another connection's commit drops them. No byte written, sync or answer changes.

**Consequence.** A server on a large log uses up to 64 MiB more, and up to as much again when guards are batched, which read on a second connection.
