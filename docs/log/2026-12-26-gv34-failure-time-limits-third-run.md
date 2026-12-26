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
  - packages/cli/test/tui/twin.test.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The whole projects run again at 4a87f9662, after the second review's fix. Only time limits failed: two guard-harness tests (300 s) of core's 6,559, and one of twin.test.ts (30 s) of the command line's 1,830. The review met one more: its noninterference report run exited 1 after its test had passed, since the embedded Postgres folder was still busy (EBUSY) when the teardown removed it.

**Why.** Load, four gates at a time: each file passes alone at its unchanged limit, in 183 and 35 s. The third is the machine's file locking, not the card.

**Result.** Server, MCP, bench and scripts pass whole. `make test-invariants` exits 0 (115, 50 and 3 tests), the noninterference file included, and so do `make test-e2e` and the 19 runner fixtures with the GateMem bench. The leakage script gives the committed row byte for byte.

**Consequence.** No limit was changed.
