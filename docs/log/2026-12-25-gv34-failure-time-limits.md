---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/runner/test/b3.test.ts
  - packages/server/test/leakage.test.ts
  - packages/core/test/bench/guard-harness.test.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** Time limits missed in the whole runs beside other agents' suites: the leak suite's alike test (30 s), two guard-harness tests (300 s), the palette test in reach.test.ts (30 s), noninterference's two Postgres properties (900 s) and b3.test.ts's Letta acceptance (300 s).

**Why.** Load for the first four: each passes since at its unchanged limit, the first three alone, noninterference in the whole server run. Not b3: it misses its limit alone too, and so does the unmodified base (12bc04320), run alone the same hour. Its 474 turns are git commits, about 89 ms a git start. Its Letta read test took 90 and 102 s on the base, 94 s here.

**Result.** No limit was changed; a raised limit left uncommitted by the interrupted attempt was reverted.

**Consequence.** b3.test.ts needs a rerun on a quiet machine before the merge; its config replays with exit 0.
