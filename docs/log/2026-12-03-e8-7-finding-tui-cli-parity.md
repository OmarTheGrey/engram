---
date: 2026-12-03
author: claude-agent
type: finding
card: E8.7
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/backlog.md
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** The findings view exists in the inspector only: no `engram findings` or resolve command, no TUI screen for the open list, no MCP tool.

**Why.** The round's addendum: do not wire the TUI unless the card says so; a backlog row is enough.

**Result.** Backlog row "Findings on the CLI and in the TUI"; the routes and `@engram/view`'s logic are ready for both.

**Consequence.** A later card adds them.
