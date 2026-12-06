---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - packages/mcp/test/consent.test.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** The agent profile's descriptions took 6,420 of their 6,500 characters, so the three consent tools could not join an existing toolset.

**Why.** ADR 0060 holds the descriptions to a tested budget; card TW6 adds a `twin` toolset with a budget of its own, 2,000 characters.

**Result.** Built first in a `consent` toolset with its own budget while card TW6 was in review; once TW6 merged, the branch was rebased and the three tools moved into the `twin` toolset, under its budget, and the `consent` toolset removed. The server instructions' consent line was shortened to keep all of them within 2,500 characters beside the CLI's tools.

**Consequence.** Later twin tools share the 2,000 characters.
