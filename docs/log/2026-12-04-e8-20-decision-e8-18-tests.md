---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/mcp-server-source.test.ts
  - packages/cli/test/tui/snippets.test.ts
  - test/e2e/mcp.e2e.test.ts
  - packages/mcp/test/handshake.ts
supersedes: none
---

**What.** Four tests card E8.18 wrote change with the new tools: the stand-in tool of the `--toolsets` test takes a toolset no CLI tool declares (it used `machine`, now real); the TUI's Try it and the e2e handshake expect the CLI tools after the built-in ones; the handshake helper takes more calls, for the e2e case of a CLI tool.

**Why.** Each test's premise (no CLI tools yet) no longer holds; none of its assertions is weakened.

**Result.** The help golden, the commands test's HELP and the eight MCP surface frames (`More flags: 15`) follow `--allow-path`, checked line by line.

**Consequence.** None.
