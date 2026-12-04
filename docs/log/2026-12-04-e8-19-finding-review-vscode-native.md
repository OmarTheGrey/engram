---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review.test.ts
  - docs/tasks/E8.19.md
supersedes: none
---

**What.** VS Code installs wrote `.vscode/mcp.json`, the file of the editor-managed Local harness that VS Code deprecates, with removal in February 2027.

**Why.** code.visualstudio.com/docs/agents/reference/mcp-configuration names the workspace root's `.mcp.json` (`mcpServers`) as the native Copilot harness's file; found by the review.

**Result.** VS Code now merges into `.mcp.json`, the file Claude Code reads, one shared `engram` entry with `type: "stdio"` for both, every other server kept; `.vscode/mcp.json` is updated only when it already holds an engram entry the installer wrote. Two tests fail on the earlier code.

**Consequence.** A Claude Code install after a VS Code one with the same flags writes nothing.
