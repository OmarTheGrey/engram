---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/configs/leakage.json
  - packages/mcp/test/leakage-agent-profile.test.ts
supersedes: none
---

**What.** `h1-leakage.json`'s MCP surface counts only card E8.16's suite, so the agent profile's probes (every twin tool, this card's two among them) are in no results row.

**Why.** The review found the row did not include the responder's MCP probes.

**Result.** The agent profile's suite runs in `vitest --project @engram/mcp` and holds the same no-leak rule; it writes no probe records.

**Consequence.** See the decision of this date on where those probes belong.
