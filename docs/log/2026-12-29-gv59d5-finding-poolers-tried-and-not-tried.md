---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - packages/core/test/db/kept-plans.test.ts
supersedes: none
---

**What.** What was tried of an undeclared pooler, and what was not.

**Why.** The fallback rests on what a pooler in transaction mode does to a session.

**Result.** The review ran a pooler of its own that hands out connections at random: 161 guards on each of four handles, over six seeds, with no error. The tests' own takes turns on two. No PgBouncer was run. From 1.21 on it can keep names for its clients in transaction mode, and whether these then stay kept through it is unknown. What a handle named before it gave up stays on the pooler's connections until they close, at most 64 on each.

**Consequence.** `docs/postgres.md` still asks for the direct address for a server. A run against PgBouncer would settle the rest.
