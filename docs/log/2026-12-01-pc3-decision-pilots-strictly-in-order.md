---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/poc-plan.md
  - docs/tasks/PC7.md
  - research/configs/pilot-design.json
  - research/results/h1-pilot-design.json
supersedes: none
---

**What.** The live pilots run strictly in the order H1, H4, H2, H3, H5, each after the previous pilot's live runs end: PC6 depends on PC5, PC7 on PC6, PC8 on PC7, PC9 on PC8, in the cards and in `docs/tasks/poc-plan.md`'s table. The orchestrator decided this under the delegation (verification finding N-2).

**Why.** Every cap sums the same ledgers. H2 run before H4 would leave H4 nothing: after H1 and H2 at their estimates the recorded total is 132.75, above H4's cap of 107.54.

**Result.** The design row's caps rule states it, with the assumption of an empty spend root at the start and that an earlier pilot cannot resume once a later one has spent (finding N-6); `make spend` before PC5 shows the starting total.

**Consequence.** No two pilots run live at once.
