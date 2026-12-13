---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: design
pillar: research
hypothesis: H4
evidence:
  - docs/log/2026-12-13-pc13-decision-instruction-arm-is-c4.md
  - research/results/h1-c4-walk.json
supersedes: none
---

**What.** The decision entry for the instruction arm called C4 "the stronger baseline".

**Why.** H1's registered Analysis already says C4 shows the model more denied leak-target items than C3 (3,511 on 574 access-control checkpoints against 1,797 on 567, `research/results/h1-c4-walk.json`), which favours enforcement.

**Result.** A superseding decision entry describes C4 as what it is and states the bias wherever T3 or F2 is shown.

**Consequence.** H1's C3 minus C4 on M1 is printed beside T3.
