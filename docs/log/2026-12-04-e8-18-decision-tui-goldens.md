---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/__frames__/surface-mcp-120x40-default.txt
  - packages/cli/test/tui/snippets.test.ts
supersedes: none
---

**What.** The three new flags are advanced in the registry; the MCP screen's eight frame goldens moved by their count only (11 to 14), and the Try it test now expects the agent profile's tool names.

**Why.** The TUI is out of the card's scope beyond goldens its default reaches.

**Result.** Each frame diff was one line, checked before updating.

**Consequence.** Backlog row "The TUI's MCP screen and the profile flags".
