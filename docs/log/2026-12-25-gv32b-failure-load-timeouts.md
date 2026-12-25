---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-harness.test.ts
  - packages/cli/test/parity.test.ts
  - packages/cli/test/tui/reach.test.ts
  - packages/runner/test/b3.test.ts
  - packages/server/test/leakage.test.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** Tests that failed on their time limits while up to nine other cards ran suites here: two of `guard-harness.test.ts` (300 seconds), the positive control of `parity.test.ts` (120), the palette walk of `reach.test.ts` (30), one of the server's `leakage.test.ts` and two of `noninterference.test.ts` (30), and one of the runner's `b3.test.ts` (300).

**Why.** Load; no assertion failed first. `b3.test.ts` writes 474 Letta commits, each a git process.

**Result.** At unchanged limits the first three pass alone and the server files in a later whole run. `b3.test.ts` failed alone three times while the machine stayed loaded and passes alone once it eased (13 tests, 282 seconds). The config it replays took 448 seconds on 12bc04320 and 278 to 563 here, with equal output: load, not this card.

**Consequence.** Its limit leaves little room on Windows; it is worth running first on a quiet machine.
