---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/src/log/segment.ts
  - packages/core/src/log/cut.ts
  - packages/core/test/property/rollup.test.ts
  - packages/core/test/property/segments.test.ts
  - "make test-one T=packages/core/test/property/rollup.test.ts"
supersedes: none
---

**What.** Two cuts of the log. `engram log rollup` moves the next seq range's read events and explanation rows into a signed, compressed file and leaves stubs; `engram log seal`, under shred only, copies the chain since the last segment into a segment file. Chain version 3 (boundaries, stubs), migration 16 (`rollups`, `segments`; 15 before GV4 merged), `engram log verify --segment`, MCP tools `engram_log_rollup` and `engram_log_seal`, the TUI's log verify screen.

**Why.** Feedback F11: logs growing at scale. Reads grow fastest and hold no content.

**Result.** Both properties pass on SQLite and embedded Postgres. Pilot-run code edited: `packages/core/src/log/chain.ts`, `verify.ts`, `merkle.ts`, migration 16. Registered bytes: unmoved; presets untouched, a log never cut stays version 2, the 14 fixture replays exit 0, gatemem's predictions kept sha256 9f24b09c.

**Consequence.** Migration 16 since the rebase over GV4; the merge step regenerates both residue rows.
