---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/setup.test.ts
  - packages/cli/test/tui/twin.test.ts
supersedes: none
---

**What.** In the first whole run of the CLI project, two tests timed out: `setup.test.ts` ("exits 2 within seconds, with no secret and no stack trace, for doctor and write", at 50 seconds) and `tui/twin.test.ts` (the twin profile screen's drive, at 30 seconds).

**Why.** Machine load: several agents ran test suites at once. Neither file touches the guard.

**Result.** Each passes when run alone (26 and 4 tests). The other failures of that run were the guard's own (the help snapshot, the palette frames, the video, the registry's and the keys' lists, the parity probe) and were fixed.

**Consequence.** None.
