---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/runner/test/b3-acceptance.ts
  - packages/runner/test/b3-reach.test.ts
  - packages/runner/test/b3.test.ts
supersedes: none
---

**What.** Card B3's acceptance runs each of GateMem's three checkpoints in a test file of its own, and its cross-principal read in a fourth.

**Why.** Its Letta store commits all 474 turns, a few git processes each, one after another; on a busy Windows PC the one test took 270 to 550 seconds against a limit of 300.

**Result.** With three workers beside other work the whole took 155 seconds, its longest test 133. Every assertion is kept: each checkpoint on every store with its rerun, and one run of all three on the stores in this process, for their order and their summary.

**Consequence.** Cards GV54 and GV56 each held this point; it is done here. The time of a Letta write itself is the git processes' and is the adapter's to bring down.
