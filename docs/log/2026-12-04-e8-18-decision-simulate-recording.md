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
supersedes: none
---

**What.** memory_simulate replays the session's writes, reads, promotions and retention sweeps, with actors agent and, under delegation, authority.

**Why.** Those are the workload format's operations; audit tools append no event, and memory_get, lint and the resolves are not workload operations.

**Result.** Tested: a write, a read and a promotion replay as three outcomes.

**Consequence.** nothing
