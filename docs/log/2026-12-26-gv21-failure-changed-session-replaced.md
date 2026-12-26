---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres-worker.ts
  - packages/core/src/db/postgres.ts
  - packages/core/test/db/reconnect.test.ts
supersedes: none
---

**What.** A Postgres handle whose session was changed by a bare `SET` closes when its connection is lost (ADR 0024). It did when the loss showed in a call. When the worker heard of it between two calls, the next call ran on a new session without the setting, and nothing said so.

**Why.** The worker connects again by itself and was not told that the session may not be replaced. No test held the rule.

**Result.** Each request of such a handle is marked (`pinned`), and the worker refuses it on any connection but its own; the handle then closes, whenever the loss is heard of. A `SET` the server refused no longer marks the handle. Three tests, one of them failing before.

**Consequence.** No surface of Engram makes a bare `SET`; only a caller of core that does was exposed.
