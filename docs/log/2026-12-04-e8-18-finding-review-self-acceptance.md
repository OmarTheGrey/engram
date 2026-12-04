---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent-fixes.test.ts
  - packages/mcp/src/agent/tools.ts
  - docs/decisions/XXXX-mcp-agent-profile.md
supersedes: none
---

**What.** Review finding 1: under delegation the agent can accept its own guard-held or screen-held write in its person scope; the docs had said the plane refuses it.

**Why.** ADR 0049 lets the owner acting as user accept in its person scope, and delegation makes the agent that owner. Under the orchestrator's decision on the review of 2026-12-04, the lead's no-exceptions instruction keeps it possible.

**Result.** memory_approve and memory_promote take a confirm token whose plan names the item, version, the hold's rule and reason, and the target; the act is attested delegated; under --authority model it is the plane's deny. The instructions, the hold line, the descriptions and the ADR now say so. The test fails with the approve plan removed.

**Consequence.** An injected recalled memory could ask for an acceptance; the plan, the tag and the instructions are the defence.
