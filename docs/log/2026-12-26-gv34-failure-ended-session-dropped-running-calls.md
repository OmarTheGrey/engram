---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/transports.ts
  - packages/mcp/test/session-drain.test.ts
supersedes: none
---

**What.** When the HTTP transport ended a session, a call still running never got its answer: the client waited, and a write among them had committed, so sending it again stored it twice. This card's new ending made it likelier; eviction and idle expiry always had it.

**Why.** The session closed its transport at once, and the SDK drops a pending reply on close. Card RV5 fixed the same fault for stdio alone. The recheck found it.

**Result.** An ended session takes nothing new and closes when its last running call is answered. The wait ends after five minutes; a call given up is told, by its own id, that its outcome is not known and to look before sending it again. Tests with a slow read and a slow write for each ending failed first.

**Consequence.** A client's own DELETE closes at once and tells them the same.
