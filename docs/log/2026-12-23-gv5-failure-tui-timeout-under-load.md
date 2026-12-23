---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/twin.test.ts
supersedes: none
---

**What.** In the fix pass's full CLI run (1,781 tests), the twin profile screen's walk-through (card TW10) timed out at its 30 seconds; the other 1,779 passed. Rerun alone it passed, all four of its tests, in 34 seconds of wall time.

**Why.** Load: `make test-invariants` ran beside it, with embedded Postgres, and other agents worked on the machine. The test drives the terminal interface through many commands, each a full plane call, and touches nothing the fix pass changed.

**Result.** Recorded as load, not a defect, as the round's rule asks: both runs reported.

**Consequence.** None for the card; the test's 30 seconds stays as its owner set it.