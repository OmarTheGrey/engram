---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent-fixes.test.ts
  - packages/mcp/test/leakage-agent-profile.test.ts
supersedes: none
---

**What.** Review finding 5: the governance tools' allow paths were untested, and the leak suite's resolve and procedure probes only met unknown ids.

**Why.** A tool tested only on its refusals can be broken on its one useful path.

**Result.** Allow paths: a conflict resolved, a replay checked and admitted, a held write refused and retired under a routed policy, findings resolved. The leak suite seeds each probe actor's own findings, conflict and procedure and asserts those probes reach the plane. It caught that plans read the timeline (an offboarded member's erased items), fixed by describing only an item the read filter shows.

**Consequence.** nothing
