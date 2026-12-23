---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV40
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/read-reason.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
  - packages/server/test/guard-route.test.ts
  - packages/kit/test/kit.test.ts
  - packages/mcp/test/agent.test.ts
  - packages/cli/test/guard.test.ts
supersedes: none
---

**What.** `Plane.guard(actor, { question, candidates })`: up to 200 item ids an external retriever proposes come back as the subset the read filter admits, in the retriever's order, each explained, capped at k; the read event records `; guard; <p> ids proposed, <a> admitted`. Served as `POST /guard`'s `candidates`, `memory_guard`'s, the kit's `recall(text, { candidates, k })` through the guard, and `engram guard --candidate`, with a skill example, leak probes on every surface, a noninterference kit request and a GV3 oracle and plan check.

**Why.** ADR 0073, decision 18: a team keeps its vector database; the plane still decides what reaches the model.

**Result.** Pilot-run code edited: `packages/core/src/plane/read.ts`, `packages/core/src/plane/read-reason.ts`, `packages/core/src/items.ts`. Registered bytes: candidates absent runs the read as before; the 14 runner fixture replays, `make bench BENCH=gatemem` and the GV1 guard tests pass unchanged.

**Consequence.** Bring your own retriever is a governed path on every surface.
