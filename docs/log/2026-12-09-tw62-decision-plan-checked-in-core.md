---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/person-acts.ts
  - packages/core/src/plane/person-acts.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** The confirm token's plan is checked by core, not only by the MCP dispatch: under delegation each person act must name the plan core words for its subject as it stands (an opt-out with its declared seq, a guess at its version, a question at its version with the answer). Missing is `engram/delegated/plan`, different is `engram/delegated/stale`, both asked last. An import's and a key's plan is the tool's words; core checks its form only.

**Why.** A token lives in one MCP session; a delegate key over HTTP has none. Recording the plan in the log makes the invariant's "a confirm token's plan" checkable from the log alone.

**Result.** Every surface (MCP, a delegate key, in process) is held to the same plan.

**Consequence.** A plan's words are an interface: changing them makes old plans stale, never wrong.
