---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/E8.19.md
  - packages/cli/src/mcp-install.ts
supersedes: none
---

**What.** Each harness's files were taken from its own documentation, read on 2026-12-04 (table and URLs in the card file); a file the harness writes as state, or whose place is in flux, is printed, not edited.

**Why.** The brief asks for the conservative path where the docs are unclear.

**Result.** Edited: `.mcp.json`, `.codex/config.toml` (or `$CODEX_HOME/config.toml`), `.cursor/mcp.json`, `.vscode/mcp.json` (`servers`, type stdio) or `~/.copilot/mcp-config.json`, `.gemini/settings.json`, `opencode.json` (V1 `mcp.engram`, which V2 still reads; V2 `mcp.servers` when the file uses it), Claude Desktop's platform file with `--user`. Printed: Claude Code's `~/.claude.json` (its state file), Windsurf's config (between `~/.codeium/windsurf` and Devin Desktop's `.devin`), and `generic`.

**Consequence.** ADR 0061, decision 2; a harness that moves its files is one change to `layoutOf`.
