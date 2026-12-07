---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW12
chapter: discussion
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/skill-calls.ts
  - packages/mcp/skill/engram/references/loops.md
supersedes: none
---

**What.** Over MCP alone a facet grant can never grant anything an agent session wrote: every fact the session states is `model` (cards TW1, TW61), so the plan refuses each under `engram/write/grant`. Only facts the person stated at their own terminal or in the inspector can be shared, and the session's grant of them is the person's act under delegated authority.

**Why.** The skill's example had to show a plan and its confirmation, and its workspace held no fact of the person's.

**Result.** The skill's runner gains a line, `<!-- engram-call facts: [...] -->`, naming facts written as the person before a loop; the loop shows the plan, the confirm and a facet of guesses refused as a whole.

**Consequence.** This is ADR 0063 decision 4 working as designed; card TW8's confirmation is what turns a guess into something shareable.
