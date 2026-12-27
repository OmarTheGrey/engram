---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV68
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/test/scale/log-1m.test.ts
  - docs/tasks/GV68.md
supersedes: none
---

**What.** `engram log rollup` fails on a long log: it holds its whole range in memory and writes it as one string.

**Why.** The million-event case of `make test-scale` had only been run at smoke size. It was run whole on 2026-12-28.

**Result.** At 1,000,000 events the process ran out of memory in the cut. At 400,000 it threw `Invalid string length`. At 200,000 and 50,000 the test passed whole: appending stayed constant in the log's length, both cuts verified, and opening from the snapshot replayed only the tail. The cut is one transaction, so nothing is written when it fails.

**Consequence.** Card GV68 makes a long cut in parts. Until then a long log is cut with `--through`, a part at a time. The claims about a log's length are not yet shown at a million events.
