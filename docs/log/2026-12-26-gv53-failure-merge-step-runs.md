---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/runner/test/b3.test.ts
  - packages/runner/test/lint-faults.test.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** At the merge step two suites exited 1 on time limits: core on two guard-harness tests (300 s), and the runner with its neighbours on b3.test.ts (300 s) and lint-faults.test.ts (30 s).

**Why.** Other cards' suites ran beside them. b3's Letta pass starts about 1,400 git processes, so its time measures the machine.

**Result.** Alone at unchanged limits, guard-harness passes, and lint-faults passes 19 of 19. b3 alone passed its limit four more times while other work ran, then passed 13 of 13 in 239 s on a calmer machine. Its leftover-folder assertion failed only in runs that had timed out. Every other gate exits 0: the invariants, the other suites, the end-to-end tests, pytest and the replays.

**Consequence.** No limit was raised. Card GV54's items 11 and 13 hold the two tests.
