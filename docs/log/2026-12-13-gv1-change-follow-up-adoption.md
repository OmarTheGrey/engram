---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/guard-route.test.ts
  - packages/mcp/test/agent.test.ts
  - docs/tasks/GV31.md
supersedes: none
---

**What.** The follow-up closes the three items GV1's verification left: (1) `POST /guard` and `memory_guard` serve the adoption's age rounded down to whole seconds (`age_ms` a multiple of 1000 in the contract; `age()` keeps the exact value), and GV31 declares the field; (2) `memory_guard` says nothing of a store when there is none, and words a store with no pass apart from one with a pass of a stated age; (3) a test runs two sessions' loops on one log and one store, interleaved.

**Why.** The age's phase moves with how much the store's owner holds; the no-store sentence was false.

**Result.** The two-loops test passed before any change: each record adopted once, no pass failed, the chain verifies. Pilot-run code edited: `packages/server/src/routes.ts`, `contract.ts`. Registered bytes: only the guard's response moved, a call no registered config makes; `make api-check` and `make test-invariants` pass.

**Consequence.** None beyond the fix.
