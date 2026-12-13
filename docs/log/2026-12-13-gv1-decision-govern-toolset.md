---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV1
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/test/agent.test.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/tui/keys.ts
supersedes: none
---

**What.** ADR 0060's amendment of card GV1: a `govern` toolset, listed by default and by `--toolsets govern`, with its own tested description budget of 3,000 characters (`memory_guard` takes 227); the rest of the profile keeps 6,800 (6,774 used) and twin 4,300. No instructions line names the guard. The terminal interface reaches `engram guard` by G on the read screen, with the screen's question.

**Why.** ADR 0073's Consequences ask card GV1 for the budget, sized for cards GV10 to GV39, about a dozen tools at under 250 characters. The instructions take 2,477 of their 2,500 characters with every toolset; the line tried took them to 2,585. Home is full (card TUI-W), and the guard is the read's sibling.

**Result.** The listing, budget, trim and reach tests pass.

**Consequence.** A Govern card whose tool does not fit raises the budget in its own amendment.
