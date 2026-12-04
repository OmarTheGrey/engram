---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/index.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** Two additive edits in packages/mcp: its index exports the kit's functions (`ConfirmTokens`, `errorResult`, `nextLine`, `withheld`, `answered`, `canonical`, `DELEGATION_HEADER`), not only its types; and `ROUTES_TO_CLI_TOOLS` names the tool of each route card E8.20 added, which E8.18's every-route test skips and `packages/cli/test/mcp-cli-tools.test.ts` holds to a listed CLI tool.

**Why.** ADR 0060 says the kit is exported for this card, but only the types were; packages/mcp cannot name the CLI's tools as built-ins.

**Result.** Every route still has a tool, now checked across both packages.

**Consequence.** A later route served by a CLI tool adds its entry there.
