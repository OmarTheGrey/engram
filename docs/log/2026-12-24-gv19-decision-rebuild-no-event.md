---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0060-mcp-agent-profile.md
  - packages/cli/src/log.ts
supersedes: none
---

**What.** `engram log rebuild` and `engram_log_rebuild` append no event and no attestation; ADR 0060's amendment now says so and why.

**Why.** The review asked for a governance event per rebuild or a statement. A rebuild changes no event and its result is a function of the events (a full replay, or a checked snapshot and the events after it); its only lasting mark is the reach epoch's generation. An event would move the log's head and the very projection being rebuilt. The tool's answer and the client's transcript record the call.

**Result.** The lead's instruction of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Consequence.** Who rebuilt a projection, and when, is not in the log.
