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
  - packages/cli/test/guard.test.ts
  - docs/tasks/GV31.md
supersedes: none
---

**What.** The follow-up closes GV1's three verification items: (1) `POST /guard` and `memory_guard` serve the adoption's age rounded down to whole seconds (`age()` keeps the exact value), and GV31 declares the field; (2) `memory_guard` says nothing of a store when there is none, and words a store with no pass apart from one with a pass's age; (3) two sessions' loops on one log and one store are tested interleaved. Also: the CLI guard test that passed by chance compares like with like, and the help and AGENTS.md say how the guard ranks.

**Why.** The age's phase moves with how much the owner holds; the no-store sentence was false.

**Result.** The two-loops test passed before any change: each record adopted once, the chain verifies. Pilot-run code edited: `packages/server/src/routes.ts`, `contract.ts`. Registered bytes: only the guard's response moved, a call no registered config makes.

**Consequence.** None beyond the fix.
