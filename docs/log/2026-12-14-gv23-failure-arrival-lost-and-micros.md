---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/app.ts
  - packages/core/src/export/otel.ts
  - packages/server/test/guard-stats.test.ts
supersedes: none
---

**What.** Two first attempts failed their tests. The served time was never recorded: arrivals were kept in a WeakMap keyed by the Request, and Hono's body limit replaces `c.req.raw`, so the route's lookup found nothing. And `isoPlus` turned 59.999 s plus 2.0004 ms into .001001: adding the offset in microseconds to an epoch's microseconds, near 1.8e15, a double's spacing of a quarter moved the rounding.

**Why.** Neither was in a comment or a test before.

**Result.** The arrival is kept on the request's context (`c.set`), and the offset is rounded on its own before it is added. Both tests pass.

**Consequence.** None beyond the fix.
