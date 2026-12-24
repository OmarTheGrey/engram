---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/core/src/db/durability.ts
  - AGENTS.md
supersedes: none
---

**What.** Doctor's durability check reads back a setting it chose: SQLite's synchronous is a per-connection setting, and inspectDurability sets NORMAL on its own read-only connection only when `--durability normal` is given. So `engram doctor` cannot tell which mode a running `engram serve` or `engram mcp` uses; it states what a surface opened with the same `--durability` commits under.

**Why.** The review read the line in AGENTS.md ("read back from the connection") and the module comment in durability.ts as claiming more than that.

**Result.** AGENTS.md, CLAUDE.md and durability.ts now say "the mode a surface opened with the same --durability commits under, as the backend reports it", that doctor cannot see another process's mode, and that `engram_doctor` states its own session's. The stray JSDoc of hasLog, left above inspectDurability's, moved back to hasLog.

**Consequence.** No code change to the check; the claim matches what it can know.
