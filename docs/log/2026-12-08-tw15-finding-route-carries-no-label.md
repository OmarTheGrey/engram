---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW15
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/commands.ts
  - docs/tasks/TW43.md
supersedes: none
---

**What.** No surface shows TW15's label yet: `POST /twin/ask`, the MCP tool `twin_ask` and `engram twin ask` answer with TW13's disclosure line (`e.refusal ?? e.disclosure`), and the stamp is nowhere on the wire.

**Why.** The card puts any surface's use of the definition out of scope (TW13's tool shows the evidence; TW17 shows the answer).

**Result.** Card TW43's Decision field says it stops if TW13's answer does not carry TW15's label; it does not. `twinEvidenceAnswer` (the evidence path) is ready for a route to return as `label`, `text` and `stamp` beside the packet.

**Consequence.** Belongs to card TW17 or TW43: one of them wires the evidence path into the route's answer (a route change, then `make api`) before TW43's screen. Crosswalk claim C55's limits say so.
