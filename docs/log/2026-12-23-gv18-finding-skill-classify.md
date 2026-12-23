---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/skill-calls.ts
  - packages/mcp/skill/engram/references/governance.md
supersedes: none
---

**What.** The skill test classed any CLI tool answer carrying a verdict as `ok`, FAILED and UNSIGNED included, since the tool answers `ok: true` for exit 1 and 3. The tested loop's `engram_log_verify` step therefore did not prove the rollup file verified; it answered UNSIGNED.

**Why.** The builder added the verdict branch to let the CLI tools' answers through, and read the verdict's presence rather than its exit.

**Result.** The class is now `ok` only for exit 0. The loop signs a checkpoint after the rollup and keeps it outside the log (`engram_log_checkpoint` with `out`), so the verify step answers OK against it.

**Consequence.** An example that expects `ok` from a verify proves an OK verdict.
