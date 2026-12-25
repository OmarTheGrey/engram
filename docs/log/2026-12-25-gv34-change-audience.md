---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/src/policy/audience.ts
  - packages/core/src/oracle.ts
  - packages/core/test/unit/plane/audience.test.ts
  - packages/core/test/property/clearance.test.ts
  - packages/core/test/property/timing-parity.test.ts
  - packages/server/src/auth.ts
  - packages/server/test/audience.test.ts
  - packages/mcp/test/audience.test.ts
supersedes: none
---

**What.** `Plane.guard(actor, { audience: Actor[] })`: an item is admitted only when the asker and every member may read it (scope or live grant, no withhold on that member) and is cleared for it at the lowest clearance among them, in its category, the owner apart (`audienceFilter`, replaced in the review's fix by `policy/audience.ts`). The reason ends `; audience <n> <digest>`. `resolveAudience` in `auth.ts` from held credentials; `audience` on `POST /guard`, `engram guard --audience`, `--audience-keys` (guard, serve, mcp, mcp install), `memory_guard`; a skill loop; the oracle's `audienceAdmits` in the twelfth invariant; a timing-parity arm.

**Why.** Card GV34; ADR 0073 decisions 13, 17 and 30.

**Result.** Tests failed first, then pass. Pilot-run code edited: `plane/read.ts`, `read-reason.ts`, `server/src/contract.ts`, `routes.ts`. Registered bytes: see gv34-finding-registered-bytes.

**Consequence.** Cards GV16 and GV36 pass a channel's members as the audience.
