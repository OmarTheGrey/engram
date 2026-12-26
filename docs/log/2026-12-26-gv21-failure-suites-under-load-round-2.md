---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/cli/test/tui/twin.test.ts
  - packages/runner/test/b3.test.ts
supersedes: none
---

**What.** On a machine shared with other agents, the server, core, cli and rest suites each failed on time limits: `leakage.test.ts` (denied ids), `guard-harness.test.ts`, `secrets.test.ts`, `tui/twin.test.ts`, `tui/reach.test.ts`, `b3.test.ts` and two Letta files.

**Why.** A full processor. In the same minutes, against limits of 30 seconds, a tree without this card and this one took: denied ids 33.4 and 31.9, `secrets` 37.0 and 30.0, `twin` 46.9 and 10.7.

**Result.** Alone, at their limits, `twin`, `reach` and both Letta files pass; `leakage.test.ts` passes with one worker, in its row's rerun.

**Consequence.** Not time limits: this card's setting missing from the noninterference list, fixed; the three tests of gv21-change-three-tests-after-review; and card GV53's oracle test, which card GV34 broke and fixed.
