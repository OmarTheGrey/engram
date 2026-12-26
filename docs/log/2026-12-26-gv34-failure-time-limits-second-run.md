---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/server/test/leakage.test.ts
  - packages/cli/test/tui/reach.test.ts
  - packages/runner/test/b3.test.ts
  - packages/runner/test/lint-faults.test.ts
supersedes: none
---

**What.** The whole projects run through the shared queue after the fix, four gates at a time: six tests missed a time limit and nothing else failed. Two guard-harness tests (300 s), the leak suite's alike test (30 s), the palette test in reach.test.ts (30 s), b3.test.ts's Letta acceptance (300 s) and one lint-faults test (30 s).

**Why.** Load: each file passes alone at its unchanged limit. b3.test.ts missed it alone once more, then passed alone in 256 s for the whole file; a copy with a longer limit, never committed, had passed every assertion in between.

**Result.** `make test-invariants` exits 0 as one command, which the build never reached: core 115 tests, noninterference and the MCP file whole. `make test-e2e` exits 0. No limit was changed.

**Consequence.** b3.test.ts stays close to its limit on this machine, on the base too.
