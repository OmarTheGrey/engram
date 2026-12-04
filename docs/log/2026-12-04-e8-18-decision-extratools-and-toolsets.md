---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/profile.ts
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** `extraTools` lists CLI-supplied tools through the same dispatch; `--toolsets` trims the listing to core plus named toolsets.

**Why.** packages/mcp cannot import packages/cli, so card E8.20 hands its tools in; clients with small tool budgets need a shorter list.

**Result.** Tested: an extra tool is listed last and dispatched, a duplicate name refused, toolsets trim and an unknown one is refused.

**Consequence.** No secret may be put in any tool result: an extra tool writes it to a file and answers the path and a masked id.
