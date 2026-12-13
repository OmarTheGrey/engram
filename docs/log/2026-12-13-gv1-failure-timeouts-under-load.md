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
  - packages/cli/test/person-acts.test.ts
supersedes: none
---

**What.** Whole runs of the CLI project timed out under machine load. The first: `setup.test.ts` ("exits 2 within seconds", 50 seconds) and `tui/twin.test.ts` (30 seconds). The final run, with the MCP project beside it: 24 tests in 22 files, 23 at their timeout and one over `setup.test.ts`'s 15-second bound (16.8 seconds), among them `person-acts.test.ts`, `doctor.test.ts`, `hook.test.ts` and the TUI's parity and snippet tests.

**Why.** Several agents ran suites at once. None of the failing tests touches the guard.

**Result.** Each file of the first run passes alone (26 and 4 tests); the 22 files of the final run pass run one file at a time (457 tests). The first run's other failures were the guard's own (help snapshot, palette frames, video, registry and keys lists, parity probe) and were fixed.

**Consequence.** None.
