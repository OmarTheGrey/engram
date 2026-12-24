---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/log.ts
  - packages/cli/src/tools/local.ts
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** `engram log rebuild [--full] [--fast]` and the MCP tool `engram_log_rebuild` (audit toolset, authority side, refused under `--noninterference`) rebuild the projection in place; the CLI tools' description budget rises from 4,500 to 4,650 (ADR 0060's amendment of 2026-12-24).

**Why.** Card GV52's row 41: `engram log verify --projection` could name a difference and no surface could repair it. The CLI tools held 4,497 of 4,500 characters; the tool's 122 did not fit, and trimming other cards' descriptions would drop facts their tests and the skill rely on.

**Result.** CLI and MCP surface tests, a skill example, the leak probe and the parity exemption; the TUI's log verify screen gains a button.

**Consequence.** Row 41 closed.
