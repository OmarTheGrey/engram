---
date: 2026-12-26
author: claude-orchestrator
type: change
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/ablations.py
  - research/tests/test_ablations.py
  - packages/core/bench/guard.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: docs/log/2026-12-25-pc17-change-partial-latency-status.md
---

**What.** An overloaded latency cell settles only on the registered number of runs, all quiet. Before, one overloaded run, or five on a noisy machine, settled it (independent recheck).

**Why.** A noisy machine overloads by itself, so an overload there says nothing of the arm.

**Result.** Too few runs give `insufficient` and a run that was not quiet `not quiet`, before an overload is read. Card GV2's harness ended a cell at its first overloaded run, so no overloaded cell could have reached five; the ablations now ask it for every run. The half reads `measured` only when every cell is; otherwise its status, which the register shows, says how many cells were measured and how many overloaded. Any other cell leaves it `partial`.

**Consequence.** The timing run takes somewhat longer where an arm overloads.
