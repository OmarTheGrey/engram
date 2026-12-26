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

**What.** A session of `engram mcp --http` kept the actor its credential named when it began. When the operator narrowed that credential's memberships in its file, every later call of the session, a guard included, still read by the old ones until the session ended.

**Why.** Card E8.12 (22 November 2026, #94) compares who a request's credential is, not what it may read. The key file has been open to it since, 34 days; card GV32b's reread made the subjects file live too, except here.

**Result.** A session whose credential's level, memberships or source changed ends with the transport's 404, and the client starts another. Tests over both files failed first.

**Consequence.** On an earlier version the workaround is to revoke the key and make another: a revoked key was always refused. `engram serve` binds the actor at each request and was never affected; card GV36's gateway must too.
