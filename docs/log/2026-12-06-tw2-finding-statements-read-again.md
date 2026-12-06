---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW2
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/TW2.md
  - packages/mcp/src/agent/tools.ts
  - packages/server/src/routes.ts
  - packages/cli/src/tools/workspace.ts
supersedes: none
---

**What.** Each of card TW2's seven statements, read again on main at `21f37396`, still held; its line numbers had moved.

**Why.** The card was written against `88269a5f` on 2026-12-05; fourteen Twin cards merged since.

**Result.** `memory_grants` is at line 1071 of `packages/mcp/src/agent/tools.ts`, not 1413, and `ROUTE_TOOLS.promote`, `.approve` and `.changeGrants` at 2047, 2049 and 2054; `POST /erase` at `packages/server/src/routes.ts` line 686, not 544; `memory_erase` at `packages/cli/src/tools/workspace.ts` line 259, not 244. Already partly done: card TW38 amended ADR 0042 decision 4 for delegate keys (AM19), so the new amendment covers only the MCP sentence; cards TW1 and TW3 had amended ADR 0049's "Why" and decision 4. The card said to number after TW1's G18 and AM18; cards TW38 to TW40 had taken rows to G23, I10 and AM21, so TW2 took G24, I11 and AM22 to AM24. "Three backlog rows" in its Why is two rows and the status lines.

**Consequence.** None.
