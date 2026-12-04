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
  - docs/decisions/0061-installing-engram-into-any-harness.md
supersedes: none
---

**What.** The card follows the lead's amendment of 2026-12-04: "no i dont want the mcp to leave anything to the user everything should be available to do via the agent using engram to use the platform fully without exceptions".

**Why.** It replaces every place the first brief told the agent to hand an act to its user.

**Result.** The skill teaches every operation as the agent's own under delegated authority, with the confirm token for irreversible acts, and tells the agent to report what it did rather than ask first; its section "What the plane still denies, and why" replaces "what the agent cannot do". The installer leaves no approval step for Claude Code, and its core, `installEngram`, prints nothing and returns a report so card E8.20 can serve it as a tool.

**Consequence.** Phase B reconciles the governance loops with E8.18's real tools and authority field.
