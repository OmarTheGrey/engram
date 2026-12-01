---
date: 2026-12-01
author: claude-agent
type: finding
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - AGENTS.md
supersedes: none
---

**What.** For branch `cliupgrade`: this card adds `engram review list`, `engram review approve <itemId> --to <scope> [--reviewed-version <n>]`, `engram review reject <itemId> --note <text> [--to <scope>] [--reviewed-version <n>]` and `engram mcp --review`, and a TUI screen for the queue.

**Why.** The card's step 6.

**Result.** All three entries have `home: false`; the queue opens from the palette and with `A` on Promote.

**Consequence.** Card TUI-W decides whether the queue gets a Home row.
