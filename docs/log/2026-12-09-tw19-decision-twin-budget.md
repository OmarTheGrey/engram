---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - docs/decisions/0060-mcp-agent-profile.md
supersedes: none
---

**What.** The twin toolset's description budget rises from 2,850 (card TW17's) to 3,900 characters; the eight voice tools take 1,045 beside the 2,806 of the others, 3,851 in all (the eighth, `twin_voice_hide_label`, from the review) (ADR 0060's amendment of 2026-12-09).

**Why.** The lead's words of 2026-12-09 make every act reachable over MCP: read, learn, lock, seen, confirm, draft, label. Folding them into fewer tools would put unlike acts (a content write and a governance act) behind one name and one side of the route table.

**Result.** Each description stays under 300 characters; the rest of the profile keeps its 6,500.

**Consequence.** As cards TW11 and TW16 did, the budget follows the toolset.
