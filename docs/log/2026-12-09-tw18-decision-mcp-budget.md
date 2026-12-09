---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** The twin toolset's description budget is raised from 2,850 to 3,250 characters, by an amendment to ADR 0060 that adds the three tools' rows.

**Why.** `twin_hold`, `twin_held` and `twin_delivered` did not fit beside the toolset's other tools; every description stays under 300.

**Result.** The agent profile lists 53 tools in eight toolsets; AGENTS.md's count (33 in seven, stale) is corrected.

**Consequence.** A later twin card raises it again by an amendment.
