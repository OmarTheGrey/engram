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
  - packages/cli/test/mcp-audience.test.ts
supersedes: none
---

**What.** A session of `engram mcp --http` kept the actor its credential named when it began. When the operator narrowed that key's or subject's memberships, every later call of the session, a guard included, still read by the old ones, until the session ended.

**Why.** Card E8.12 compares who a request's credential is, not what it may read. Older than this card for the key file; card GV32b's reread made the subjects file live too, except here.

**Result.** A session whose credential's level, memberships or source changed ends with the transport's 404, and the client starts a new one, which reads by the file as it stands. Tests over both files failed first.

**Consequence.** `engram serve` was never affected: it binds the actor at each request. Card GV36's gateway should bind at each request too.
