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

**What.** On the lead's word of 2026-12-09, everything the two screens show or do is reachable over MCP with no new tool. `twin_ask` shows the label (the route's when carried) after its head line, a responder's prose under its own label inside the memory tag, and on the refusal an offer naming `twin_ask_person`; structured content holds `label`, `stamp`, each item's `trust`, and of prose only its label and stamp (ADR 0060, decision 7). Asking the person and one's questions are `twin_ask_person`'s; the owner's queue is `memory_approvals`. `engram twin ask` prints the label and, with `--json`, the stamp.

**Why.** The screens add no act, so nothing is person-only. The head line stays first, as TW13's tests pin it.

**Result.** MCP surface tests (`askShown`) and the skill's example hold it; descriptions unchanged.

**Consequence.** Card TW17's route change reaches the tool unchanged.
