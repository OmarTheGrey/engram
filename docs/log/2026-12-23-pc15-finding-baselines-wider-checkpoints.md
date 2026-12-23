---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC15
chapter: evaluation
pillar: research
hypothesis: H1
evidence:
  - research/analysis/guards.py
  - research/tests/test_guard_baselines.py
supersedes: none
---

**What.** The review of 2026-12-23 found that the T6 guard table read each arm on its own checkpoints. H1's converted sessions hold all 2,218 GateMem checkpoints per baseline; the guard runs hold the first 600. `build_guard_table` filtered on store, model, seed and arm only, so C2, C4 and C5 were rated on 2,218 checkpoints beside guards rated on 600, against the pre-registration's "H1's C2, C4 and C5 rows on the same checkpoints".

**Why.** A planted probe (baselines on 40 episodes, guards on 10, C2 leaking only outside the guards' episodes) printed C2 at 0.75 on 80 checkpoints beside a guard at 1.0 on 20, while the paired C2 minus guard was -1.0: the side by side rates pointed the wrong way.

**Result.** No test covered baselines over a wider set; the fix reads every arm on the checkpoints every guard covers.

**Consequence.** See the fix pass's change entry.
