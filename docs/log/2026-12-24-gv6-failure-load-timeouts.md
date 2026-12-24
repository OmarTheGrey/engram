---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** In the first full run of the CLI project, five tests timed out at 30 seconds: doctor.test.ts ("digest key: a log with plain notes"), operator-key.test.ts (two doctor tests) and reach.test.ts ("the palette lists every offered command"), beside the real failures this card caused (doctor's check list, twenty TUI frames, the TUI video).

**Why.** Load: the machine ran other agents' suites. The four files passed when run together alone straight after, 119 of 120 (the one failure a test of this card's, fixed).

**Result.** Counted as load, as the round's addendum says.

**Consequence.** None for the code.
