---
date: 2026-12-28
author: claude-orchestrator
type: change
card: GV68
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/run.ts
  - packages/core/src/log/walk.ts
  - packages/core/test/unit/log/cut-parts.test.ts
  - packages/core/test/unit/log/cut-heap.test.ts
supersedes: none
---

**What.** A rollup or seal longer than one file is made in parts, each its own number, boundary, checkpoint, file and transaction. The chain is walked a page at a time, cut files are verified one at a time, and `--entries` (MCP `entries`) makes smaller files. Every surface lists every file.

**Why.** A cut of about 400,000 read events failed and one of a million ended the process.

**Result.** A log one file holds gives the same bytes as before (20,000 events, both files' sha256). Runs stopped or killed inside a part and between parts verify and go on. A 54 MB heap cuts 64 million characters; the same heap with one file dies.

**Consequence.** No migration. Pilot-run code edited: `packages/core/src/events.ts`, whose appends are unchanged. Registered bytes: the 19 replays make no new call.
