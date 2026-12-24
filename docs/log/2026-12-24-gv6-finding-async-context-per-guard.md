---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/batch.ts
  - packages/server/test/guard-batch.test.ts
  - packages/core/test/unit/plane/batched-commit.test.ts
supersedes: none
---

**What.** A collector that records several callers' events in one transaction must run each caller's decision and record in that caller's own async context. Two stores hang on it: the reason context (a delegated key's tail and the clauses core worded, reason-context.ts) and the server's attestation of each event (attest.ts). Run from the batch's timer, every event would take the context of the guard that opened the batch.

**Why.** AsyncLocalStorage follows the call that scheduled the timer, not the call whose event is being appended.

**Result.** Each member keeps an `AsyncResource` made at submission; its prepare, decision, record and redecision run in it. A core test holds two guards under two key tails to their own tails, and a server test holds two guards to their own attestations.

**Consequence.** Any later batching (GV7, GV22) must keep the same rule.
