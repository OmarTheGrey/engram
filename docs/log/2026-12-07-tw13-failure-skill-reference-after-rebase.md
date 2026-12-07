---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: TW13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/skill/engram/references/tools.md
  - packages/mcp/test/skill-tools.test.ts
supersedes: none
---

**What.** After the rebase over card TW12, `packages/mcp/test/skill-tools.test.ts` failed in the fix pass's gate run: the committed tool reference was stale.

**Why.** Card TW12 added `twin_grant_facet` and card TW13 `twin_ask`; the rebase kept each side's `tools.md` lines but the generated file, which lists the twin toolset in one line, was neither side's.

**Result.** `make skill` rewrote it (42 tools); the skill's tests pass (57 with the agent profile's).

**Consequence.** A rebase over a card that adds an MCP tool reruns `make skill`.
