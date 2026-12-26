---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/runner/test/b3.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/core/test/unit/log/projection-verify.test.ts
  - packages/cli/test/tui/twin.test.ts
  - docs/tasks/GV56.md
supersedes: none
---

**What.** At ad82dd0fe `make test-invariants` passed whole, as did server, bench, scripts, the six small projects and the replays. Three whole runs met time limits: core 3 tests (guard-harness 2, projection-verify 1), cli 1 (twin screen), runner 1 (b3's Letta acceptance test, whose store folder then failed a second check).

**Why.** Four gate slots were busy. b3 is not load: its Letta pass is 474 turns, each a git commit.

**Result.** Alone at unchanged limits guard-harness, projection-verify and the twin screen pass. b3 times out at 300 seconds alone, on a near idle machine too. A scratch copy of the file with its limit lifted passed all 13 tests; the file took 374 seconds.

**Consequence.** b3's assertions hold on this branch and its time does not. Its limit is not raised here; card GV56 takes the Letta write.
