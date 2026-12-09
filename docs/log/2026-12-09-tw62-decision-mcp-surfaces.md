---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/skill/engram/references/loops.md
  - packages/mcp/test/skill-examples.test.ts
supersedes: none
---

**What.** Every capability is an MCP tool of the agent profile: the acts through their existing tools (`as_person` on `memory_import`, `memory_ingest` and `engram_key_create`), notices through the new `twin_notices`. `/acts/plan` is the one route with no tool, since each act's first call asks it. The skill's examples are tested, a loop seeding a colleague's question (`asked:`) for the answer example.

**Why.** The round 3 addendum: every capability reachable through the MCP, an exception only with its reason.

**Result.** No exception besides `/acts/plan`, explained here.

**Consequence.** `make skill` regenerated the tool reference.
