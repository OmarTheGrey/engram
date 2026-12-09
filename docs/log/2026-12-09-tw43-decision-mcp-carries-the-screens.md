---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW43
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/twin-ask.test.ts
  - packages/mcp/skill/engram/references/loops.md
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** On the lead's word of 2026-12-09, every datum and act of the two screens is reachable over MCP with no new tool: `twin_ask` gains the label (the answer's first line after the tool's head line), and in structured content `label`, `stamp`, each item's `trust` and `prose`; asking the person and listing one's questions are `twin_ask_person`'s already; the owner's queue is `memory_approvals`. `engram twin ask` gains the label line and, with `--json`, `label` and `stamp`.

**Why.** The screens add no act, so nothing is person-only and nothing is refused to a delegated agent. The label sits after the head line so the head stays the tool's status line, as TW13's tests pin it.

**Result.** MCP surface tests and the skill's example (`save: label=label`) hold it; descriptions unchanged, so the twin budget is untouched.

**Consequence.** Card TW17's route change reaches the MCP tool with no change to its definition.
