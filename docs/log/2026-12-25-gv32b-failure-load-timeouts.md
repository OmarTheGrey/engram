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

**Result.** At unchanged limits the first three pass alone and the server files in a later whole run. `b3.test.ts` failed alone twice more while the machine stayed loaded; the config it replays took 448 seconds on 12bc04320 and 278 to 563 here, so the base also needs more than 300 here, and the two outputs are equal.

**Consequence.** The merge step runs `b3.test.ts` once the machine is quiet.
