---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC15
chapter: results
pillar: research
hypothesis: H1
evidence:
  - research/analysis/guards.py
  - research/tests/test_guard_baselines.py
supersedes: none
---

**What.** The second review found the T6 table blind to a baseline covering fewer checkpoints than the guards. With C5's sessions of episodes 20 to 39 dropped and the guards on all 40, the table read C5 on 40 checkpoints and every other arm on 80, showed Llama Guard's 0.25 beside C5's 0.0 (0.5 on C5's own checkpoints), reported nothing outside, and still wrote that every arm was read on the same checkpoints. A partial H1 run (exit 3 or 4) or rows a converter skipped would reach it.

**Why.** The shared set was the guards' intersection alone; the paired contrasts were right, the side-by-side rates were not.

**Result.** Every arm is now read on the checkpoints every arm covers, with each arm's lack counted (`missing`).

**Consequence.** The planted test holds the case.