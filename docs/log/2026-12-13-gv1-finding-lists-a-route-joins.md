---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/property/delegation.test.ts
  - packages/server/test/contract.test.ts
  - packages/server/test/leakage.test.ts
  - packages/mcp/test/leakage-agent-profile.test.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** A new Plane method, route, tool and command must join seven closed lists, each held by a test that fails until it does: the Plane methods invariant 1 classifies (`invariants.test.ts`), the content routes the delegation invariant calls (`CONTENT_CALLS`), the routes the contract test hits through the generated client, the server's and the MCP agent profile's leak probes, `ROUTE_TOOLS`, and the terminal interface's reach paths (with the registry test's list of added commands). The guard is in each, with a leak check of its own in invariant 1.

**Why.** Cards GV7, GV10, GV16, GV23, GV34 and GV39 add routes or tools; this is the list they will meet.

**Result.** Every list holds the guard, and each suite passes.

**Consequence.** None beyond the list.
