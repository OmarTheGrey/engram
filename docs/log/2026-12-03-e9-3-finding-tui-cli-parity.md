---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/backlog.md
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** The Knowledge screens exist only in the inspector: no CLI command, TUI screen or MCP tool calls the four routes.

**Why.** The round's addendum keeps TUI wiring out unless the card asks for it.

**Result.** A backlog row under "Follow-ups from card E9.3" names the commands, each one client call registered with `home: false`.

**Consequence.** A later card wires them.
