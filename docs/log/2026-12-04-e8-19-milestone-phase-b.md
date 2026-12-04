---
date: 2026-12-04
author: claude-agent
type: milestone
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/skill-examples.test.ts
  - packages/mcp/test/skill-tools.test.ts
  - packages/mcp/test/skill-registry.test.ts
  - test/e2e/mcp-install.e2e.test.ts
  - docs/decisions/0061-installing-engram-into-any-harness.md
supersedes: none
---

**What.** Phase B of card E8.19 after card E8.18 merged (#235, ADR 0060): the skill reconciled with the agent profile's 33 tools, its examples executable, its tool reference generated, the skill served as resources and prompts, and the installer's report naming both actors.

**Why.** The lead's request of 2026-12-04 asks for a skill any harness can use with no human input; an example that does not run would teach an agent a call that fails.

**Result.** 14 loops and their 38 calls run through the MCP client on scratch workspaces, the token flow included (`pnpm exec vitest run --project @engram/mcp`: 20 files, 265 tests); the e2e install case launches the written command and finds the agent profile under delegation, `memory_context`'s two sources, the skill resource and its prompts.

**Consequence.** Card E8.20 adds `engram_install` over `installEngram`.
